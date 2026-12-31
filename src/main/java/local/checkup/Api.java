package local.checkup;

import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import jakarta.servlet.http.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class Api {
 private final Clinic clinic;
 private final BookingService bookings;
 private final Assistant assistant;
 public Api(BookingService bookings,Assistant assistant,Clinic clinic){this.clinic=clinic;this.bookings=bookings;this.assistant=assistant;}
 record Login(String user,String password){}
 record Question(String question){}
 @PostMapping("/login") Map<String,String> login(@RequestBody Login input,HttpServletRequest req){
  if(!clinic.login(input.user(),input.password()))throw new Access(false);
  var session=req.getSession();req.changeSessionId();session.setAttribute("user",input.user());return Map.of("user",input.user());
 }
 @PostMapping("/register") void register(@RequestBody Login l){clinic.register(l.user,l.password);}
 void admin(HttpSession s){if(!user(s).equals("admin"))throw new Access(true);}
 private List<Map<String,Object>> catalogRows(List<Map<String,Object>> rows,String owner,String... keys){
  // Admin needs complete data to operate the reversible show-fixtures switch.
  return "admin".equals(owner)?rows:FixtureVisibility.displayRows(rows,owner,keys);
 }
 @GetMapping("/catalog") Object catalog(HttpSession s){var u=user(s);return Map.of("sites",catalogRows(clinic.listSites(),u,"name"),"items",catalogRows(clinic.listItems(),u,"name"),"packs",("admin".equals(u)?clinic.packs():FixtureVisibility.displayPacks(clinic.packs(),u)));}
 @GetMapping("/desk") Object desk(HttpSession s){admin(s);return Map.of("members",clinic.jdbc().queryForList("select username,tier,enabled from clinic_account where role_name='MEMBER'"),"stats",clinic.jdbc().queryForMap("select count(*) as total,coalesce(sum(case when status='PAID' then amount_cents else 0 end),0) as paid_cents from clinic_bill"),"docs",clinic.docs(),"tickets",clinic.jdbc().queryForList("select * from service_ticket order by id desc limit 100"));}
 @PostMapping("/admin/sites") void site(@RequestBody Clinic.Site v,HttpSession s){admin(s);clinic.site(v);}
 @PostMapping("/admin/items") void item(@RequestBody Clinic.Item v,HttpSession s){admin(s);clinic.item(v);}
 @PostMapping("/admin/packages") void pack(@RequestBody Clinic.Pack v,HttpSession s){admin(s);clinic.pack(v);}
 @PostMapping("/admin/slots") void slot(@RequestBody Clinic.Slot v,HttpSession s){admin(s);clinic.slot(v);}
 @PostMapping("/admin/members") void member(@RequestBody Clinic.Member v,HttpSession s){admin(s);clinic.member(v);}
 @PostMapping("/admin/documents") void doc(@RequestBody Clinic.Doc v,HttpSession s){admin(s);clinic.doc(v);}
 @PostMapping("/orders/{id}/pay") void pay(@PathVariable long id,HttpSession s){clinic.pay(id,member(s));}
 @PostMapping("/admin/reports/{id}") void report(@PathVariable long id,@RequestBody Clinic.Note v,HttpSession s){admin(s);clinic.report(id,v.text());}
 @GetMapping("/inbox") Object inbox(HttpSession s){var u=user(s);return Map.of("events",clinic.jdbc().queryForList("select * from clinic_event where username=? order by id desc limit 50",u),"tickets",clinic.jdbc().queryForList("select * from service_ticket where username=? order by id desc",u));}
 @PostMapping("/tickets") void ticket(HttpSession s,@RequestBody Clinic.Note n){clinic.jdbc().update("insert into service_ticket(username,question) values(?,?)",member(s),Clinic.field(n.text(),500));}
 @PostMapping("/admin/tickets/{id}") void reply(HttpSession s,@PathVariable long id,@RequestBody Clinic.Note n){admin(s);if(clinic.jdbc().update("update service_ticket set reply=? where id=?",Clinic.field(n.text(),1000),id)==0)throw new IllegalArgumentException("工单不存在");}
 @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class) ResponseEntity<?> conflict(){return ResponseEntity.status(409).body(Map.of("message","记录重复或关联数据无效"));}
 @PostMapping("/logout") void logout(HttpSession s){s.invalidate();}
 private String user(HttpSession s){var u=(String)s.getAttribute("user");if(u==null || !clinic.enabled(u))throw new Access(false);return u;}
 private String member(HttpSession s){var u=user(s);if(u.equals("admin"))throw new Access(true);return u;}
 @GetMapping("/me") Map<String,String> me(HttpSession s){return Map.of("user",user(s));}
 @GetMapping("/slots") Object slots(HttpSession s){var u=user(s);return catalogRows(bookings.slots(),u,"package_name","site_name");}
 @GetMapping("/orders") Object orders(HttpSession s){var u=user(s);return bookings.orders(u,u.equals("admin"));}
 @PostMapping("/slots/{id}/book") void book(@PathVariable long id,HttpSession s){bookings.book(id,member(s));}
 @PostMapping("/orders/{id}/cancel") void cancel(@PathVariable long id,HttpSession s){bookings.cancel(id,member(s));}
 @PutMapping("/slots/{id}/capacity") void capacity(@PathVariable long id,@RequestBody JsonNode body,HttpSession s){
  if(!user(s).equals("admin"))throw new Access(true);
  JsonNode value=body!=null && body.isObject()?body.get("capacity"):null;
  if(value==null || !value.isIntegralNumber() || !value.canConvertToInt())throw new IllegalArgumentException("名额必填且必须为整数");
  bookings.capacity(id,value.intValue());
 }
 @PostMapping("/assistant") Object ask(@RequestBody Question q,HttpSession s){return assistant.answer(q.question(),user(s));}
 static class Access extends RuntimeException{final boolean forbidden; Access(boolean f){forbidden=f;}}
 @ExceptionHandler(Access.class) ResponseEntity<?> access(Access e){return ResponseEntity.status(e.forbidden?403:401).body(Map.of("message",e.forbidden?"当前账号没有此权限":"请检查账号密码或重新登录"));}
 @ExceptionHandler(MethodArgumentTypeMismatchException.class) ResponseEntity<?> pathType(){return ResponseEntity.badRequest().body(Map.of("message","路径参数格式不正确"));}
 @ExceptionHandler(HttpMessageNotReadableException.class) ResponseEntity<?> bodyType(){return ResponseEntity.badRequest().body(Map.of("message","请求体格式不正确"));}
 @ExceptionHandler({IllegalArgumentException.class,IllegalStateException.class}) ResponseEntity<?> invalid(RuntimeException e){return ResponseEntity.status(e instanceof IllegalArgumentException?400:409).body(Map.of("message",e.getMessage()));}
}
