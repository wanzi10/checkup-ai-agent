import asyncio
import os
import unittest
from agent_planner import make_graph, run_planner, should_use_planner

QUESTION="预算100元以内，帮我找还有名额的套餐并预约一个"
PACKS=[{"name":"基础体检","price_cents":9900,"discount_cents":0,"description":"基础服务","items":[]}]
SLOTS=[{"id":1,"package_name":"基础体检","site_name":"青禾中心","visit_day":"2027-01-20","start_time":"09:00","capacity":8,"booked":2},{"id":2,"package_name":"基础体检","site_name":"青禾中心","visit_day":"2027-01-20","start_time":"10:00","capacity":1,"booked":1}]


class PlannerTests(unittest.IsolatedAsyncioTestCase):
    async def test_model_decides_real_multiple_steps_and_stops_after_proposal(self):
        choices=iter([{"tool":"packages"},{"tool":"slots"},{"tool":"propose_book","arguments":{"id":1}}])
        seen=[]
        calls=[]
        async def choose(q,prior,obs):
            seen.append(list(obs));return next(choices)
        async def tool(cookie,name,args):
            calls.append((name,args))
            if name=="packages":return PACKS
            if name=="slots":return SLOTS
            return {"action":name,"id":args["id"],"slot":0,"token":"mock"}
        graph=make_graph(choose,tool,"dummy-cookie")
        result=await graph.ainvoke({"question":QUESTION,"prior":""})
        self.assertEqual(seen,[[],["packages"],["packages","slots"]])
        self.assertEqual([n for n,_ in calls],["packages","slots","propose_book"])
        self.assertEqual(result["reply"]["proposal"]["id"],1)
        self.assertNotIn("dummy-cookie",str(result["reply"]))
        self.assertEqual(len(result["reply"]["trace"]),3)

    async def test_out_of_stock_proposal_and_invalid_tool_denied(self):
        choices=iter([{"tool":"packages"},{"tool":"slots"},{"tool":"propose_book","arguments":{"id":2}},{"tool":"pay","arguments":{"id":1}}])
        calls=[]
        async def choose(q,prior,obs):return next(choices)
        async def tool(cookie,name,args):
            calls.append(name)
            return PACKS if name=="packages" else SLOTS
        result=await make_graph(choose,tool,"cookie").ainvoke({"question":QUESTION})
        self.assertEqual(calls,["packages","slots"])
        self.assertNotIn("proposal",result["reply"])

    async def test_read_retry_and_explicit_proposal_failure_not_retried(self):
        choices=iter([{"tool":"packages"},{"tool":"slots"},{"tool":"propose_book","arguments":{"id":1}}])
        calls=[]
        async def choose(q,prior,obs):return next(choices)
        async def tool(cookie,name,args):
            calls.append(name)
            if name=="packages":
                if calls.count(name)==1:raise ValueError("retry safe")
                return PACKS
            if name=="slots":return SLOTS
            raise ValueError("proposal response lost")
        result=await make_graph(choose,tool,"cookie").ainvoke({"question":QUESTION})
        self.assertEqual(calls,["packages","packages","slots","propose_book"])
        self.assertNotIn("proposal",result["reply"])

    async def test_admission_retains_legacy_cases(self):
        for question in ("我的订单","预约时段 2","取消预约 4","推荐预算100元以内的套餐","如何取消预约？"):
            self.assertFalse(should_use_planner(question),question)
        self.assertTrue(should_use_planner(QUESTION))

    async def test_explicit_preview_allowed_even_when_execution_forbidden(self):
        q="请先查看套餐和排班，帮我找一个基础体检仍有名额的时段并生成预约确认提案，不要执行"
        choices=iter([{"tool":"packages"},{"tool":"slots"},{"tool":"propose_book","arguments":{"id":1}}])
        calls=[]
        async def choose(q,prior,obs):return next(choices)
        async def tool(cookie,name,args):
            calls.append(name)
            if name=="packages":return PACKS
            if name=="slots":return SLOTS
            return {"action":name,"id":args["id"],"slot":0,"token":"mock"}
        self.assertTrue(should_use_planner(q))
        r=await make_graph(choose,tool,"cookie").ainvoke({"question":q})
        self.assertEqual(calls,["packages","slots","propose_book"])
        self.assertEqual(r["reply"]["proposal"]["id"],1)

    async def test_readonly_explicit_scopes_and_no_proposals(self):
        q="先查我的会员信息和订单，然后看看我能预约哪些时段，告诉我结果但不要代我预约"
        # Model tries unrelated packages then early final and a forbidden proposal.
        choices=iter([{"tool":"packages"},{"tool":"member"},{"tool":"final","answer":"too early"},{"tool":"orders"},{"tool":"slots"},{"tool":"propose_book","arguments":{"id":1}},{"tool":"final","answer":"查询完成"}])
        calls=[]
        async def choose(q,prior,obs):return next(choices)
        async def tool(cookie,name,args):
            calls.append(name)
            return {"member":{"tier":"普通"},"orders":[],"slots":SLOTS}[name]
        self.assertTrue(should_use_planner(q))
        r=await make_graph(choose,tool,"cookie").ainvoke({"question":q})
        self.assertEqual(calls,["member","orders","slots"])
        self.assertNotIn("proposal",r["reply"])
        self.assertEqual(r["reply"]["mode"],"Agent 多步规划")

    async def test_knowledge_admission(self):
        for q in ("第一次来，怎样才能选好机构和体检时间？","怎么选择体检套餐和预约时段？","如何选择预约机构？"):
            self.assertFalse(should_use_planner(q),q)


    @unittest.skipUnless(os.getenv("RUN_LIVE_PLANNER")=="1","opt-in live model, simulated tools only")
    async def test_real_model_mock_business_data(self):
        calls=[]
        async def tool(cookie,name,args):
            calls.append((name,args))
            if name=="packages":return PACKS
            if name=="slots":return SLOTS
            if name=="member":return {"tier":"普通"}
            if name=="propose_book":
                return {"token":"not-real","action":name,"id":args["id"],"slot":0}
            return []
        result=await run_planner(QUESTION,"",tool,"simulated",chat_url="http://127.0.0.1:11434/v1/chat/completions",model="qwen3:8b")
        print("LIVE TRACE",calls,result.get("mode"))
        self.assertIn("packages",[x[0] for x in calls])
        self.assertIn("slots",[x[0] for x in calls])
        self.assertEqual(result.get("proposal",{}).get("id"),1)


if __name__=="__main__":unittest.main()

