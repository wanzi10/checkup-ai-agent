function workspaceData(){return {catalog:{packs:[],sites:[],items:[]},desk:{},inbox:{},history:[],payMode:'demo',paymentQr:''}}
const workspaceMethods={
 money(c){return (Number(c||0)/100).toFixed(2)},
 stateLabel(s){return {UNPAID:'待支付',PAID:'已支付',CANCELLED:'已关闭',REFUNDED:'已模拟退款',LEGACY:'原版预约'}[s]||s},
 register(){return this.run(async()=>{await this.api('/register','POST',{user:this.user,password:this.pass});this.msg='会员注册成功，可以登录'})},
 async loadWorkspace(){this.payMode=(await this.api('/payments/mode')).mode;this.catalog=await this.api('/catalog');if(this.me==='admin')this.desk=await this.api('/desk');else this.inbox=await this.api('/inbox')},
 wechat(o){return this.run(async()=>{const r=await this.api('/payments/'+o.id+'/native','POST');this.paymentQr=await QRCode.toDataURL(r.code_url);await this.refresh()})},
 publish(o){const text=window.prompt('输入该订单的体检报告或交付说明',o.report||'');if(text)this.change('/admin/reports/'+o.id,'POST',{text},'报告已发布')},
 confirmAction(a){return this.run(async()=>{await this.api('/agent/confirm','POST',{token:a.proposal.token});a.confirmed=true;this.msg='操作已完成';await this.refresh()})},
 async streamChat(){
  const question=this.q.trim();if(!question)return;this.q='';
  this.history.unshift({question,answer:'',mode:'正在查询'});const a=this.history[0];
  const r=await fetch('/api/agent/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question})});
  if(!r.ok)throw Error('助手请求失败');const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='',done=false;
  while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});
   let end;while((end=buffer.indexOf('\n\n'))>=0){const frame=buffer.slice(0,end);buffer=buffer.slice(end+2);
    if(!frame.startsWith('data:'))continue;const e=JSON.parse(frame.slice(5));if(e.error)throw Error(e.error);
    if(e.meta)Object.assign(a,e.meta);if(e.delta)a.answer+=e.delta;if(e.replace){a.answer=e.replace;a.mode=e.mode}if(e.done)done=true;
   }
  }if(!done)throw Error('回答中断，请重试');
 }
};
const clinicWorkspace={props:['vm'],
 data(){return {section:'机构',site:{name:'',address:''},item:{name:'',description:''},pack:{name:'',description:'',price:9900,discount:0,items:[]},slot:{name:'',site:0,day:'',time:'09:00',capacity:8},doc:{title:'',body:''},message:'',reply:{}}},
 methods:{save(path,data){return this.vm.change(path,'POST',data,'已保存')},async importDoc(e){const f=e.target.files[0];if(f){this.doc.title=f.name.replace(/\.[^.]+$/,'');this.doc.body=await f.text()}}},
 template:`<section v-if="vm.me==='admin'"><h1>运营工作台</h1><p>订单 {{vm.desk.stats?.total}} 笔 · 已支付金额 ¥{{vm.money(vm.desk.stats?.paid_cents)}}</p>
 <nav><button v-for="s in ['机构','体检项目','套餐促销','发布时段','会员','知识库','客服']" @click="section=s" :class="{on:s===section}">{{s}}</button></nav>
 <form v-if="section==='机构'" @submit.prevent="save('/admin/sites',site)"><label>机构名称<input v-model="site.name" required></label><label>地址<input v-model="site.address" required></label><button :disabled="vm.busy">保存机构</button><p v-for="s in vm.catalog.sites">{{s.name}} · {{s.address}} <button type="button" @click="site={...s}">编辑</button></p></form>
 <form v-if="section==='体检项目'" @submit.prevent="save('/admin/items',item)"><label>项目名称<input v-model="item.name" required></label><label>服务说明<input v-model="item.description" required></label><button :disabled="vm.busy">保存项目</button><p v-for="i in vm.catalog.items">{{i.name}} <button type="button" @click="item={...i}">编辑</button></p></form>
 <form v-if="section==='套餐促销'" @submit.prevent="save('/admin/packages',pack)"><label>套餐名称<input v-model="pack.name" required></label><label>用途说明<input v-model="pack.description" required></label><label>原价（分）<input type="number" min="0" v-model.number="pack.price"></label><label>立减（分）<input type="number" min="0" v-model.number="pack.discount"></label><label v-for="i in vm.catalog.items"><input type="checkbox" :value="i.id" v-model="pack.items">{{i.name}}</label><button :disabled="vm.busy">保存套餐</button><p v-for="p in vm.catalog.packs">{{p.name}} <button type="button" @click="pack={name:p.name,price:p.price_cents,discount:p.discount_cents,description:p.description,items:p.items.map(i=>i.id)}">编辑</button></p></form>
 <form v-if="section==='发布时段'" @submit.prevent="save('/admin/slots',slot)"><label>机构<select v-model.number="slot.site" required><option v-for="s in vm.catalog.sites" :value="s.id">{{s.name}}</option></select></label><label>套餐<select v-model="slot.name" required><option v-for="p in vm.catalog.packs">{{p.name}}</option></select></label><label>日期<input type="date" v-model="slot.day" required></label><label>时间<input type="time" v-model="slot.time" required></label><label>总名额<input type="number" min="1" max="999" v-model.number="slot.capacity"></label><button :disabled="vm.busy">发布</button></form>
 <article v-if="section==='会员'" v-for="m in vm.desk.members"><strong>{{m.username}}</strong><select v-model="m.tier"><option>普通</option><option>优享</option></select><label><input type="checkbox" v-model="m.enabled" :true-value="1" :false-value="0">启用账号</label><button :disabled="vm.busy" @click="save('/admin/members',{...m,enabled:!!m.enabled})">保存会员</button></article>
 <div v-if="section==='知识库'"><form @submit.prevent="save('/admin/documents',doc)"><label>导入文本<input type="file" accept=".txt,.md" @change="importDoc"></label><label>标题<input v-model="doc.title" required></label><label>正文<textarea v-model="doc.body" rows="5" required></textarea></label><button :disabled="vm.busy">发布新版本</button></form><article v-for="d in vm.desk.docs"><strong>{{d.title}} · v{{d.version_no}}</strong><p>{{d.body}}</p><button @click="doc={title:d.title,body:d.body}">修订</button></article></div>
 <article v-if="section==='客服'" v-for="t in vm.desk.tickets"><strong>{{t.username}}</strong><p>{{t.question}}</p><p>{{t.reply}}</p><input v-model="reply[t.id]" placeholder="客服答复"><button :disabled="vm.busy" @click="save('/admin/tickets/'+t.id,{text:reply[t.id]})">提交回复</button></article></section>
 <section v-else><h1>消息中心</h1><form @submit.prevent="save('/tickets',{text:message})"><label>人工客服<textarea v-model="message" required></textarea></label><button :disabled="vm.busy">提交工单</button></form><article v-for="t in vm.inbox.tickets"><strong>{{t.question}}</strong><p>{{t.reply||'等待客服回复'}}</p></article><p v-for="e in vm.inbox.events">{{e.created_at}} · {{e.details}}</p></section>`};

