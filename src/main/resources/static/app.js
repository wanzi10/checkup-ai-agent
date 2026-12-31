const {createApp}=Vue;
createApp({
 data:()=>({...workspaceData(),me:null,user:'member1',pass:'',tab:'',slots:[],orders:[],q:'',answer:null,msg:'',busy:false}),
 computed:{tabs(){return [this.me==='admin'?'排班管理':'可约时段',this.me==='admin'?'全部预约':'我的预约','预约助手','套餐与机构',this.me==='admin'?'运营工作台':'消息中心']}},
 async mounted(){try{this.me=(await this.api('/me')).user;this.tab=this.tabs[0];await this.refresh()}catch{}},
 methods:{...workspaceMethods,
  async api(path,method='GET',body){const r=await fetch('/api'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
   const text=await r.text();if(!r.ok)throw Error(text?JSON.parse(text).message:'请求失败');return text?JSON.parse(text):null},
  async run(fn){if(this.busy)return;this.busy=true;this.msg='';try{await fn()}catch(e){this.msg=e.message}finally{this.busy=false}},
  login(){return this.run(async()=>{this.me=(await this.api('/login','POST',{user:this.user,password:this.pass})).user;this.tab=this.tabs[0];await this.refresh()})},
  logout(){return this.run(async()=>{await this.api('/logout','POST');this.me=null;this.answer=null;this.orders=[];this.slots=[];this.q='';this.history=[];this.desk={};this.inbox={}})},
  async refresh(){let [slots,orders]=await Promise.all([this.api('/slots'),this.api('/orders')]);this.slots=slots.map(s=>({...s,edit:s.capacity}));this.orders=orders;await this.loadWorkspace()},
  has(id){return this.orders.some(o=>o.slot_id===id && o.active)},
  change(path,method,body,msg){return this.run(async()=>{try{await this.api(path,method,body);this.msg=msg}finally{await this.refresh()}})},
  book(s){return this.change('/slots/'+s.id+'/book','POST',null,'预约成功，可在「我的预约」查看')},
  cancel(o){return this.change('/orders/'+o.id+'/cancel','POST',null,'预约已取消，名额已释放')},
  capacity(s){return this.change('/slots/'+s.id+'/capacity','PUT',{capacity:s.edit},'总名额已保存')},
  ask(){return this.run(()=>this.streamChat())}
 }
}).component('clinic-workspace',clinicWorkspace).mount('#app');
