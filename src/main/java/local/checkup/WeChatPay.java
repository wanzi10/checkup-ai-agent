package local.checkup;

import java.util.Map;
import com.wechat.pay.java.core.RSAPublicKeyConfig;
import com.wechat.pay.java.core.notification.*;
import com.wechat.pay.java.service.payments.nativepay.NativePayService;
import com.wechat.pay.java.service.payments.nativepay.model.*;
import com.wechat.pay.java.service.payments.model.Transaction;
import jakarta.servlet.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;

@RestController
@RequestMapping("/api/payments")
public class WeChatPay {
 private final JdbcTemplate db;
 private final Clinic clinic;
 private final NativePayService sdk;
 private final NotificationParser parser;
 static boolean enabled(){return "wechat".equals(System.getenv("CHECKUP_PAYMENT_MODE"));}
 private static String config(String name){return Clinic.field(System.getenv("WX_"+name),1024);}
 WeChatPay(JdbcTemplate db,Clinic clinic){
  this.db=db;this.clinic=clinic;
  if(enabled()){
   var cfg=new RSAPublicKeyConfig.Builder().merchantId(config("MCH_ID")).merchantSerialNumber(config("SERIAL")).privateKeyFromPath(config("PRIVATE_KEY_PATH")).publicKeyId(config("PUBLIC_KEY_ID")).publicKeyFromPath(config("PUBLIC_KEY_PATH")).apiV3Key(config("API_V3_KEY")).build();
   sdk=new NativePayService.Builder().config(cfg).build();
   parser=new NotificationParser(new RSAPublicKeyNotificationConfig.Builder().publicKeyId(config("PUBLIC_KEY_ID")).publicKeyFromPath(config("PUBLIC_KEY_PATH")).apiV3Key(config("API_V3_KEY")).build());
  }else{sdk=null;parser=null;}
 }
 @GetMapping("/mode") Map<String,String> mode(){return Map.of("mode",enabled()?"wechat":"demo");}
 private String owner(HttpSession s){var u=(String)s.getAttribute("user");if(u==null||!clinic.enabled(u))throw new Api.Access(false);return u;}
 private String tradeNo(long id){return "CK"+id;}
 @PostMapping("/{id}/native") Map<String,String> prepay(@PathVariable long id,HttpSession session){
  var u=owner(session);if(!enabled())throw new IllegalStateException("未启用微信商户支付");
  db.update("update clinic_bill set status='PENDING',channel='WECHAT' where reservation_id=? and status='UNPAID' and amount_cents>0 and exists(select 1 from reservation where id=? and owner_name=? and active=1)",id,id,u);
  var amounts=db.queryForList("select b.amount_cents from clinic_bill b join reservation r on r.id=b.reservation_id where r.id=? and r.owner_name=? and r.active=1 and b.status='PENDING' and b.channel='WECHAT'",Integer.class,id,u);
  if(amounts.isEmpty())throw new IllegalStateException("订单不可支付");
  var req=new PrepayRequest();req.setAppid(config("APP_ID"));req.setMchid(config("MCH_ID"));req.setDescription("青禾体检预约");req.setOutTradeNo(tradeNo(id));req.setNotifyUrl(config("NOTIFY_URL"));var amount=new Amount();amount.setTotal(amounts.get(0));amount.setCurrency("CNY");req.setAmount(amount);
  return Map.of("code_url",sdk.prepay(req).getCodeUrl());
 }
 private void settle(Transaction t){
  if(!"SUCCESS".equals(String.valueOf(t.getTradeState()))||!config("APP_ID").equals(t.getAppid())||!config("MCH_ID").equals(t.getMchid())||!"CNY".equals(t.getAmount().getCurrency())||!t.getOutTradeNo().matches("CK[0-9]+"))throw new IllegalArgumentException("支付通知与商户配置不符");
  long id=Long.parseLong(t.getOutTradeNo().substring(2));
  int updated=db.update("update clinic_bill set status='PAID' where reservation_id=? and status='PENDING' and channel='WECHAT' and amount_cents=?",id,t.getAmount().getTotal());
  if(updated==0 && db.queryForObject("select count(*) from clinic_bill where reservation_id=? and status='PAID' and channel='WECHAT' and amount_cents=?",Integer.class,id,t.getAmount().getTotal())==0)throw new IllegalStateException("支付状态或金额不匹配");
 }
 @PostMapping("/{id}/sync") Map<String,String> reconcile(@PathVariable long id,HttpSession s){
  var u=owner(s);if(!enabled()||db.queryForObject("select count(*) from reservation r join clinic_bill b on b.reservation_id=r.id where r.id=? and r.owner_name=? and b.channel='WECHAT'",Integer.class,id,u)==0)throw new IllegalArgumentException("订单不可查询");
  var req=new QueryOrderByOutTradeNoRequest();req.setMchid(config("MCH_ID"));req.setOutTradeNo(tradeNo(id));var t=sdk.queryOrderByOutTradeNo(req);if("SUCCESS".equals(String.valueOf(t.getTradeState())))settle(t);return Map.of("state",String.valueOf(t.getTradeState()));
 }
 @PostMapping("/notify") ResponseEntity<Void> notify(@RequestBody String raw,HttpServletRequest r){
  if(!enabled())return ResponseEntity.notFound().build();
  var params=new com.wechat.pay.java.core.notification.RequestParam.Builder().serialNumber(r.getHeader("Wechatpay-Serial")).timestamp(r.getHeader("Wechatpay-Timestamp")).nonce(r.getHeader("Wechatpay-Nonce")).signature(r.getHeader("Wechatpay-Signature")).body(raw).build();
  Transaction t;try{t=parser.parse(params,Transaction.class);}catch(RuntimeException ex){return ResponseEntity.status(401).build();}
  settle(t);return ResponseEntity.noContent().build();
 }
}
