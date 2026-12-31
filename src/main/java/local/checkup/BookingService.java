package local.checkup;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.dao.DuplicateKeyException;

@Service
public class BookingService {
 private final JdbcTemplate db;
 public BookingService(JdbcTemplate db){this.db=db;}
 public List<Map<String,Object>> slots(){
  return db.queryForList("select s.id,s.package_name,visit_day,start_time,capacity,booked,c.name as site_name,p.price_cents,p.discount_cents from checkup_slot s left join clinic_site c on c.id=s.site_id left join exam_package p on p.name=s.package_name where visit_day > current_date order by visit_day,package_name");
 }
 public List<Map<String,Object>> orders(String user, boolean all){
  String query="select r.id,r.slot_id,r.owner_name,r.active,s.package_name,s.visit_day,s.start_time,b.amount_cents,b.status,b.channel,t.note as report from reservation r join checkup_slot s on r.slot_id=s.id left join clinic_bill b on b.reservation_id=r.id left join exam_report t on t.reservation_id=r.id";
  return all?db.queryForList(query+" order by r.id desc"):db.queryForList(query+" where r.owner_name=? order by r.id desc",user);
 }
 @Transactional
 public void book(long slot,String user){
  if(db.update("update checkup_slot set booked=booked+1 where id=? and booked<capacity and visit_day>current_date",slot)==0)
   throw new IllegalStateException("时段已满或不可预约");
  try{db.update("insert into reservation(slot_id,owner_name,active) values(?,?,1)",slot,user);}
  catch(DuplicateKeyException ex){throw new IllegalStateException("你已预约这个时段");}
  db.update("insert into clinic_bill(reservation_id,amount_cents,status,channel) select r.id,greatest(0,p.price_cents-p.discount_cents-case when a.tier='优享' then 1000 else 0 end),'UNPAID','DEMO' from reservation r join checkup_slot s on r.slot_id=s.id join exam_package p on p.name=s.package_name join clinic_account a on a.username=r.owner_name where r.slot_id=? and r.owner_name=? and r.active=1",slot,user);
  db.update("update clinic_bill b join reservation r on r.id=b.reservation_id set b.status='PAID', b.channel='FREE' where r.slot_id=? and r.owner_name=? and r.active=1 and b.amount_cents=0",slot,user);
  db.update("insert into clinic_event(username,details) values(?,?)",user,"已创建预约，时段 #"+slot);
 }
 @Transactional
 public void cancel(long id,String user){
  var slots=db.queryForList("select slot_id from reservation where id=? and owner_name=?",Long.class,id,user);
  if(slots.isEmpty()) throw new IllegalStateException("找不到可取消的预约");
  long slot=slots.get(0);
  // Lock the slot first, preserving the same lock order as booking.
  db.queryForObject("select id from checkup_slot where id=? for update",Long.class,slot);
  if(db.update("update reservation set active=null where id=? and active=1 and exists(select 1 from checkup_slot where id=? and visit_day>current_date)",id,slot)==0)
   throw new IllegalStateException("预约已取消或已到体检日");
  if(db.queryForObject("select count(*) from clinic_bill where reservation_id=? and channel='WECHAT' and status in ('PENDING','PAID')",Integer.class,id)>0)throw new IllegalStateException("此订单已发起微信支付，请先联系客服处理关单或退款");
  if(db.queryForObject("select count(*) from exam_report where reservation_id=?",Integer.class,id)>0)throw new IllegalStateException("报告已发布，无法取消");
  db.update("update clinic_bill set status=case when status='PAID' and channel='DEMO' then 'REFUNDED' else 'CANCELLED' end where reservation_id=?",id);
  db.update("insert into clinic_event(username,details) values(?,?)",user,"已取消预约 #"+id);
  db.update("update checkup_slot set booked=booked-1 where id=?",slot);
 }
 public void capacity(long id,int value){
  if(value<0 || value>999)throw new IllegalArgumentException("名额应在 0 到 999 之间");
  if(db.update("update checkup_slot set capacity=? where id=? and booked<=? and visit_day>current_date",value,id,value)==0)
   throw new IllegalStateException("总名额不能低于已预约数，且时段必须有效");
 }
}
