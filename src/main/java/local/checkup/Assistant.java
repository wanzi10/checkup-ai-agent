package local.checkup;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

@Service
public class Assistant {
 record Entry(String title,List<String> keywords,String text){}
 record Source(String title,String text){}
 record Reply(String mode,String answer,List<Source> sources){}
 private final List<Entry> entries;
 private final BookingService bookings;
 private final ObjectMapper json;
 public Assistant(BookingService bookings,ObjectMapper json) throws Exception {
  this.bookings=bookings;this.json=json;
  try(var in=new ClassPathResource("knowledge.json").getInputStream()){
   entries=List.of(json.readValue(in,Entry[].class));
  }
 }
 public Reply answer(String q,String user){
  if(q==null || q.isBlank() || q.length()>300)throw new IllegalArgumentException("请输入 1 到 300 字的问题");
  if(q.matches(".*(诊断|报告|症状|生病|治疗|用药|指标).*"))return new Reply("服务范围","本助手提供预约服务。体检报告解读请咨询医生。",List.of());
  if(q.matches(".*(我的预约|我预约|我订的|我.*几点体检|我的订单).*")){
   var lines=bookings.orders(user,false).stream().filter(r->r.get("active")!=null)
    .map(r->"#"+r.get("id")+" "+r.get("package_name")+" "+r.get("visit_day")+" "+r.get("start_time")).toList();
   return new Reply("当前账号 · 数据库查询",lines.isEmpty()?"当前没有有效预约。":String.join("\n",lines),List.of());
  }
  var hits=entries.stream().filter(e->e.keywords().stream().anyMatch(q::contains))
   .sorted(Comparator.comparingLong((Entry e)->e.keywords().stream().filter(q::contains).count()).reversed())
   .limit(2).map(e->new Source(e.title(),e.text())).toList();
  if(hits.isEmpty())return new Reply("知识库检索","现有资料没有回答这个问题。可以问「怎么取消预约」或「签到要带什么」。",hits);
  String api=System.getenv("CHECKUP_CHAT_URL"),model=System.getenv("CHECKUP_CHAT_MODEL");
  if(api!=null && model!=null){
   try{
    String context=json.writeValueAsString(hits);
    var payload=Map.of("model",model,"messages",List.of(Map.of("role","system","content","只回答体检预约业务。仅依据所给资料回答，资料不足请说明。禁止诊断。"),Map.of("role","user","content","/no_think 资料："+context+"\n问题："+q)));
    var request=HttpRequest.newBuilder(URI.create(api)).timeout(Duration.ofSeconds(120)).header("Content-Type","application/json");
    var key=System.getenv("CHECKUP_CHAT_KEY");if(key!=null)request.header("Authorization","Bearer "+key);
    var response=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build().send(request.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build(),HttpResponse.BodyHandlers.ofString());
    if(response.statusCode()!=200)throw new IllegalStateException();
    var content=json.readTree(response.body()).at("/choices/0/message/content").asText("");
    if(content.isBlank())throw new IllegalStateException();
    return new Reply("RAG · "+model,content,hits);
   }catch(Exception ex){if(ex instanceof InterruptedException)Thread.currentThread().interrupt();return extracted("模型暂不可用 · 知识库原文",hits);}
  }
  return extracted("本地知识库 · 原文检索",hits);
 }
 private Reply extracted(String mode,List<Source> hits){return new Reply(mode,hits.get(0).text(),hits);}
}

