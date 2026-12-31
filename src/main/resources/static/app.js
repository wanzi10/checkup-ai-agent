const {createApp}=Vue;
createApp({
 data:()=>({...workspaceData(),me:null,user:'member1',pass:'',tab:'',slots:[],orders:[],q:'',answer:null,msg:'',busy:false}),
 computed:{
  tabs(){return [this.me==='admin'?'排班管理':'可约时段',this.me==='admin'?'全部预约':'我的预约','预约助手','套餐与机构',this.me==='admin'?'运营工作台':'消息中心']},
  showFixtures(){return (this.me==='admin'&&this.showTestData)||/^(?:ui|trial|edgeA|edgeB)[a-z0-9]{8}$/i.test(String(this.me||''))},
  visibleCatalog(){const keep=x=>this.showFixtures||!fixtureName(x.name);return {packs:this.catalog.packs.filter(keep),sites:this.catalog.sites.filter(keep),items:this.catalog.items.filter(keep)}},
  visibleSlots(){return this.slots.filter(s=>this.showFixtures||(!fixtureName(s.package_name)&&!fixtureName(s.site_name)))},
  visibleOrders(){return this.me!=='admin'||this.showFixtures?this.orders:this.orders.filter(o=>!fixtureAccount(o.owner_name)&&!fixtureName(o.package_name))},
  visibleDesk(){return {...this.desk,docs:(this.desk.docs||[]).filter(d=>this.showFixtures||!fixtureName(d.title)),members:(this.desk.members||[]).filter(m=>this.showFixtures||!fixtureAccount(m.username)),tickets:(this.desk.tickets||[]).filter(t=>this.showFixtures||!fixtureAccount(t.username))}},
  visibleStats(){return {total:this.visibleOrders.length,paid_cents:this.visibleOrders.filter(o=>o.status==='PAID').reduce((n,o)=>n+Number(o.amount_cents||0),0)}},
  hiddenCount(){return this.catalog.packs.filter(p=>fixtureName(p.name)).length+this.catalog.sites.filter(s=>fixtureName(s.name)).length+this.catalog.items.filter(i=>fixtureName(i.name)).length+(this.desk.docs||[]).filter(d=>fixtureName(d.title)).length}
 },
 async mounted(){try{this.me=(await this.api('/me')).user;this.tab=this.tabs[0];await this.refresh()}catch{}},
 methods:{...workspaceMethods,
  async api(path,method='GET',body){const r=await fetch('/api'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
   const text=await r.text();if(!r.ok)throw Error(text?JSON.parse(text).message:'请求失败');return text?JSON.parse(text):null},
  async run(fn){if(this.busy)return;this.busy=true;this.msg='';try{await fn()}catch(e){this.msg=e.message}finally{this.busy=false}},
  login(){return this.run(async()=>{this.me=(await this.api('/login','POST',{user:this.user,password:this.pass})).user;this.tab=this.tabs[0];await this.refresh()})},
  logout(){return this.run(async()=>{await this.api('/logout','POST');this.me=null;this.showTestData=false;this.answer=null;this.orders=[];this.slots=[];this.q='';this.history=[];this.desk={};this.inbox={}})},
  async refresh(){let [slots,orders]=await Promise.all([this.api('/slots'),this.api('/orders')]);this.slots=slots.map(s=>({...s,edit:s.capacity}));this.orders=orders;await this.loadWorkspace()},
  has(id){return this.orders.some(o=>o.slot_id===id && o.active)},
  change(path,method,body,msg){return this.run(async()=>{try{await this.api(path,method,body);this.msg=msg}finally{await this.refresh()}})},
  book(s){return this.change('/slots/'+s.id+'/book','POST',null,'预约成功，可在「我的预约」查看')},
  cancel(o){return this.change('/orders/'+o.id+'/cancel','POST',null,'预约已取消，名额已释放')},
  capacity(s){return this.change('/slots/'+s.id+'/capacity','PUT',{capacity:s.edit},'总名额已保存')},
  ask(){return this.run(()=>this.streamChat())}
 }
}).component('clinic-workspace',clinicWorkspace).mount('#app');
