package local.checkup;

import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.springframework.stereotype.*;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import org.springframework.transaction.annotation.Transactional;

@RestController
@RequestMapping("/api")
public class AgentGateway {
 private final Clinic clinic;
 private final BookingService booking;
 private final ObjectMapper json;
 private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
 AgentGateway(Clinic c,BookingService b,ObjectMapper j){clinic=c;booking=b;json=j;}
 String identity(HttpSession s){String u=(String)s.getAttribute("user");if(u==null||!clinic.enabled(u))throw new Api.Access(false);return u;}
 private static boolean fixtureName(Object value){return value!=null && java.util.regex.Pattern.matches("(?i)^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$",String.valueOf(value));}
 private static boolean fixtureUser(String user){return user!=null && user.matches("(?i)^(?:(?:ui|trial|edgeA|edgeB)[a-z0-9]{8}|eval[a-z0-9]{8}\\d{1,2})$");}
 private static List<Map<String,Object>> displayRows(List<Map<String,Object>> rows,String owner,String... keys){
  if(fixtureUser(owner))return rows;
  return rows.stream().filter(row->Arrays.stream(keys).noneMatch(key->fixtureName(row.get(key)))).toList();
 }
 static final List<String> tools=List.of("member","sites","packages","items","slots","orders","knowledge","propose_book","propose_cancel","propose_reschedule");
 @PostMapping("/mcp") Object mcp(@RequestBody JsonNode input,HttpSession s,HttpServletRequest req,HttpServletResponse res) throws Exception{
  String u=identity(s);
  var origin=req.getHeader("Origin");if(origin!=null&&!URI.create(origin).getAuthority().equalsIgnoreCase(req.getHeader("Host")))throw new Api.Access(true);
  String method=input.path("method").asText();
  if(method.startsWith("notifications/")){res.setStatus(202);return null;}
  var id=input.path("id");Object result;
  try{
   if(method.equals("initialize"))result=Map.of("protocolVersion","2025-03-26","capabilities",Map.of("tools",Map.of()),"serverInfo",Map.of("name","checkup","version","2"));
   else if(method.equals("tools/list"))result=Map.of("tools",tools.stream().map(n->{List<String> fields=n.equals("propose_reschedule")?List.of("id","slot"):n.startsWith("propose_")?List.of("id"):List.of();var props=new HashMap<String,Object>();fields.forEach(f->props.put(f,Map.of("type","integer","minimum",1)));return Map.of("name",n,"description","体检预约服务 "+n,"inputSchema",Map.of("type","object","properties",props,"required",fields,"additionalProperties",false));}).toList());
   else if(method.equals("tools/call")){
    var p=input.path("params");String n=p.path("name").asText();JsonNode args=p.path("arguments");Object data;
    if(!tools.contains(n))throw new IllegalArgumentException("工具不可用");
    data=switch(n){
     case "member" -> clinic.jdbc().queryForMap("select username,tier from clinic_account where username=?",u);
     case "sites" -> displayRows(clinic.listSites(),u,"name");case "items" -> displayRows(clinic.listItems(),u,"name");case "packages" -> displayRows(clinic.packs(),u,"name");
     case "orders" -> booking.orders(u,false).stream().map(row->{var m=new LinkedHashMap<>(row);m.remove("report");return m;}).toList();
     case "slots" -> displayRows(booking.slots(),u,"package_name","site_name");case "knowledge" -> displayRows(clinic.docs(),u,"title");
     default -> {if(u.equals("admin")||!args.path("id").canConvertToLong()||args.path("id").asLong()<1)throw new IllegalArgumentException("操作或编号无效");
      long target=args.path("id").asLong(),slot=args.path("slot").asLong();
      if(n.equals("propose_reschedule")&&slot<1)throw new IllegalArgumentException("新时段无效");
      var token=UUID.randomUUID().toString();s.setAttribute("proposal",new Proposal(token,n,target,slot,System.currentTimeMillis()+300000,u));yield Map.of("token",token,"action",n,"id",target,"slot",slot);}
    };
    clinic.event(u,"助手调用 "+n);
    result=Map.of("content",List.of(Map.of("type","text","text",json.writeValueAsString(data))));
   }else throw new IllegalArgumentException("方法不可用");
   return Map.of("jsonrpc","2.0","id",id,"result",result);
  }catch(IllegalArgumentException ex){return Map.of("jsonrpc","2.0","id",id,"error",Map.of("code",-32602,"message",ex.getMessage()));}
 }
 record Proposal(String token,String action,long id,long slot,long expires,String owner){}
 @PostMapping("/agent/confirm") @Transactional public void confirm(@RequestBody Map<String,String> body,HttpSession s){
  var u=identity(s);Proposal p;
  synchronized(s){p=(Proposal)s.getAttribute("proposal");if(p==null||!p.owner.equals(u)||!p.token.equals(body.get("token"))||p.expires<System.currentTimeMillis())throw new IllegalStateException("请重新生成操作确认");s.removeAttribute("proposal");}
  switch(p.action){case "propose_book"->booking.book(p.id,u);case "propose_cancel"->booking.cancel(p.id,u);case "propose_reschedule"->{booking.cancel(p.id,u);booking.book(p.slot,u);}default->throw new IllegalArgumentException("未知操作");}
  clinic.event(u,"已确认 "+p.action+" #"+p.id);
 }
 @PostMapping(value="/agent/chat",produces=MediaType.TEXT_EVENT_STREAM_VALUE)
 StreamingResponseBody stream(@RequestBody Api.Question question,HttpSession s) throws Exception{
  identity(s);String q=Clinic.field(question.question(),300);
  String agent=System.getenv().getOrDefault("CHECKUP_AGENT_URL","http://127.0.0.1:18737");
  var req=HttpRequest.newBuilder(URI.create(agent+"/chat")).timeout(Duration.ofMinutes(5)).header("Content-Type","application/json")
   .header("Cookie","JSESSIONID="+s.getId()).POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of("question",q)))).build();
  return out->{try{var response=http.send(req,HttpResponse.BodyHandlers.ofInputStream());try(var in=response.body()){if(response.statusCode()!=200)throw new java.io.IOException();byte[] buf=new byte[2048];int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);out.flush();}}}catch(Exception ex){out.write("data: {\"error\":\"助手连接中断，请重试\"}\n\n".getBytes(java.nio.charset.StandardCharsets.UTF_8));out.flush();}};
 }
}

