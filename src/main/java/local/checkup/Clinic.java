package local.checkup;

import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@Service
public class Clinic {
 private final JdbcTemplate db;
 final BCryptPasswordEncoder encoder=new BCryptPasswordEncoder();
 public Clinic(JdbcTemplate db){this.db=db;}
 record Site(String name,String address){}
 record Item(String name,String description){}
 record Pack(String name,String description,int price,int discount,List<Long> items){}
 record Slot(String name,long site,String day,String time,int capacity){}
 record Member(String username,String tier,boolean enabled){}
 record Note(String text){}
 record Doc(String title,String body){}
 static String field(String s,int max){if(s==null||s.isBlank()||s.strip().length()>max)throw new IllegalArgumentException("请检查必填内容和长度");return s.strip();}
 JdbcTemplate jdbc(){return db;}
 void event(String u,String detail){db.update("insert into clinic_event(username,details) values(?,?)",u,detail);}
 void seed(){
  boolean demo=Boolean.parseBoolean(System.getenv().getOrDefault("CHECKUP_DEMO","true"));
  for(var u:List.of("admin","member1","member2")){
   if(!demo && !u.equals("admin"))continue;
   if(db.queryForObject("select count(*) from clinic_account where username=?",Integer.class,u)==0){
    var pwd=demo?"demo2026":field(System.getenv("CHECKUP_ADMIN_PASSWORD"),72);
    if(!demo && pwd.length()<12)throw new IllegalStateException("管理员初始密码至少12位");
    db.update("insert into clinic_account(username,password_hash,role_name) values(?,?,?)",u,encoder.encode(pwd),u.equals("admin")?"ADMIN":"MEMBER");
   }
  }
  if(docs().isEmpty()){
   doc(new Doc("取消预约","在体检日前打开我的预约，点击取消预约。取消后名额会释放，模拟已付款订单会标记为已退款。报告发布后不能取消。"));
   doc(new Doc("预约流程","在可约时段选择机构、套餐和日期后提交预约。创建预约即占用一个名额，同一会员不能重复预约同一时段。"));
   doc(new Doc("到店签到","签到、报到时请按预约时间到机构服务台，出示预约编号和身份证件。"));
   doc(new Doc("订单支付","预约后可以在我的预约查看订单金额和支付状态。本演示使用模拟支付，不会扣款。"));
   doc(new Doc("会员权益","优享会员每次新预约在套餐活动价基础上再优惠10元，最低实付0元。已创建订单保持成交金额。"));
   doc(new Doc("查看体检报告","运营人员发布报告后，在我的预约里查看本人报告。报告解读请咨询医生。"));
   doc(new Doc("售后与人工客服","在消息中心填写问题提交客服工单。运营人员回复后，登录同一账号即可查看回复。"));
  }
  if(listSites().isEmpty())site(new Site("青禾体检中心","示范路 18 号"));
  if(listItems().isEmpty())item(new Item("常规检查","现场基础检查服务"));
  for(String n:List.of("基础体检","入职体检"))if(db.queryForObject("select count(*) from exam_package where name=?",Integer.class,n)==0)
   pack(new Pack(n,"面向"+(n.startsWith("入职")?"入职办理":"日常体检")+"的预约套餐",n.startsWith("入职")?15900:9900,0,List.of(((Number)listItems().get(0).get("id")).longValue())));
  db.update("insert into slot_site(slot_id,site_id) select s.id,(select min(id) from clinic_site) from checkup_slot s where not exists(select 1 from slot_site x where x.slot_id=s.id)");
  db.update("insert into clinic_bill(reservation_id,amount_cents,status,channel) select r.id,0,case when r.active=1 then 'LEGACY' else 'CANCELLED' end,'LEGACY' from reservation r where not exists(select 1 from clinic_bill b where b.reservation_id=r.id)");
 }
 void register(String u,String pw){if(u==null||!u.matches("[A-Za-z][A-Za-z0-9_]{2,39}")||pw==null||pw.length()<8||pw.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)throw new IllegalArgumentException("用户名用3至40位字母数字下划线，密码至少8位且至多72字节");
  db.update("insert into clinic_account(username,password_hash,role_name) values(?,?,'MEMBER')",u,encoder.encode(pw));
 }
 boolean login(String u,String pw){if(u==null||pw==null)return false;var rows=db.queryForList("select password_hash from clinic_account where username=? and enabled=1",String.class,u);return !rows.isEmpty()&&encoder.matches(pw,rows.get(0));}
 boolean enabled(String u){return db.queryForObject("select count(*) from clinic_account where username=? and enabled=1",Integer.class,u)>0;}
 List<Map<String,Object>> listSites(){return db.queryForList("select * from clinic_site order by id");}
 List<Map<String,Object>> listItems(){return db.queryForList("select * from exam_item order by id");}
 List<Map<String,Object>> packs(){var packs=db.queryForList("select * from exam_package order by price_cents");for(var p:packs)p.put("items",db.queryForList("select i.id,i.name from exam_item i join package_item x on i.id=x.item_id where x.package_name=?",p.get("name")));return packs;}
 void site(Site s){upsert("clinic_site","address",field(s.name,80),field(s.address,200));}
 void item(Item i){upsert("exam_item","description",field(i.name,80),field(i.description,300));}
 private void upsert(String table,String col,String name,String value){db.update("insert into "+table+"(name,"+col+") values(?,?) on duplicate key update "+col+"=?",name,value,value);}
 @Transactional public void pack(Pack p){var name=field(p.name,80);var desc=field(p.description,400);if(p.price<0||p.price>10000000||p.discount<0||p.discount>p.price||p.items==null||p.items.isEmpty())throw new IllegalArgumentException("请核对价格、促销和包含项目");
  db.update("insert into exam_package(name,price_cents,discount_cents,description) values(?,?,?,?) on duplicate key update price_cents=?,discount_cents=?,description=?",name,p.price,p.discount,desc,p.price,p.discount,desc);
  db.update("delete from package_item where package_name=?",name);for(long id:new LinkedHashSet<>(p.items))db.update("insert into package_item values(?,?)",name,id);
 }
 void migrateSlots(){
  if(db.queryForObject("select count(*) from information_schema.columns where table_schema=database() and table_name='checkup_slot' and column_name='site_id'",Integer.class)==0)
   db.execute("alter table checkup_slot add column site_id BIGINT NULL");
  db.update("update checkup_slot s join slot_site x on x.slot_id=s.id set s.site_id=x.site_id where s.site_id is null");
  db.update("update checkup_slot set site_id=(select min(id) from clinic_site) where site_id is null");
  if(db.queryForObject("select count(*) from information_schema.columns where table_schema=database() and table_name='checkup_slot' and column_name='site_id' and is_nullable='YES'",Integer.class)>0)
   db.execute("alter table checkup_slot modify column site_id BIGINT NOT NULL");
  if(db.queryForObject("select count(*) from information_schema.statistics where table_schema=database() and table_name='checkup_slot' and index_name='uq_slot_site_time'",Integer.class)==0)
   db.execute("alter table checkup_slot add unique key uq_slot_site_time(site_id,package_name,visit_day,start_time)");
  if(db.queryForObject("select count(*) from information_schema.statistics where table_schema=database() and table_name='checkup_slot' and index_name='package_name' and non_unique=0",Integer.class)>0)
   db.execute("alter table checkup_slot drop index package_name");
  if(db.queryForObject("select count(*) from information_schema.table_constraints where constraint_schema=database() and table_name='checkup_slot' and constraint_name='fk_checkup_slot_site'",Integer.class)==0)
   db.execute("alter table checkup_slot add constraint fk_checkup_slot_site foreign key(site_id) references clinic_site(id)");
 }
 @Transactional public void slot(Slot s){
  LocalDate day;try{day=LocalDate.parse(s.day);LocalTime.parse(s.time);}catch(Exception e){throw new IllegalArgumentException("日期或时间格式错误");}
  if(!day.isAfter(LocalDate.now())||s.capacity<1||s.capacity>999||s.time.length()!=5||db.queryForObject("select count(*) from exam_package where name=?",Integer.class,s.name)==0)throw new IllegalArgumentException("请核对套餐、日期和名额");
  if(db.queryForObject("select count(*) from clinic_site where id=?",Integer.class,s.site)==0)throw new IllegalArgumentException("机构不存在");
  db.update("insert into checkup_slot(site_id,package_name,visit_day,start_time,capacity) values(?,?,?,?,?)",s.site,s.name,day,s.time,s.capacity);
  db.update("insert into slot_site(slot_id,site_id) select id,site_id from checkup_slot where site_id=? and package_name=? and visit_day=? and start_time=?",s.site,s.name,day,s.time);
 }
 void member(Member m){if(!List.of("普通","优享").contains(m.tier)||db.update("update clinic_account set tier=?,enabled=? where username=? and role_name='MEMBER'",m.tier,m.enabled?1:0,m.username)==0)throw new IllegalArgumentException("会员或等级无效");}
 @Transactional public void pay(long id,String user){
  if(WeChatPay.enabled())throw new IllegalStateException("真实支付模式已启用");
  if(db.update("update clinic_bill set status='PAID',channel='DEMO' where channel='DEMO' and reservation_id=? and status='UNPAID' and exists(select 1 from reservation where id=? and owner_name=? and active=1)",id,id,user)==1)event(user,"模拟支付成功 #"+id);
  else if(db.queryForObject("select count(*) from clinic_bill b join reservation r on r.id=b.reservation_id where r.id=? and r.owner_name=? and b.status='PAID'",Integer.class,id,user)==0)throw new IllegalStateException("订单不可支付");
 }
 @Transactional public void report(long id,String note){
  var rows=db.queryForList("select r.owner_name from reservation r join clinic_bill b on b.reservation_id=r.id where r.id=? and r.active=1 and b.status in ('LEGACY','PAID') for update",String.class,id);
  if(rows.isEmpty())throw new IllegalStateException("需要有效且已支付的预约");var body=field(note,2000);
  db.update("insert into exam_report values(?,?) on duplicate key update note=?",id,body,body);event(rows.get(0),"体检报告已发布 #"+id);
 }
 @Transactional public void doc(Doc d){var title=field(d.title,100);var body=field(d.body,12000);db.update("insert into kb_doc(title,version_no,body) select ?,coalesce(max(version_no),0)+1,? from kb_doc where title=?",title,body,title);}
 List<Map<String,Object>> docs(){return db.queryForList("select d.* from kb_doc d where version_no=(select max(x.version_no) from kb_doc x where x.title=d.title) order by title");}
}
