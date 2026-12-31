function fixtureName(value){return /^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$/i.test(String(value||''))}
function fixtureAccount(value){return /^(?:(?:ui|trial|edgeA|edgeB)[a-z0-9]{8}|eval[a-z0-9]{8}\d{1,2})$/i.test(String(value||''))}
function workspaceData(){return {showTestData:false,catalog:{packs:[],sites:[],items:[]},desk:{},inbox:{},history:[],payMode:'demo',paymentQr:''}}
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
 template:`<section v-if="vm.me==='admin'" class="content-section admin-workspace">
  <div class="section-heading">
    <div><p class="eyebrow">机构服务管理</p><h1>运营工作台</h1><p class="subtitle">维护体检服务目录、排班、会员以及预约助手知识库。</p></div>
    <span class="badge badge-success">运营管理端</span>
  </div>
  <div class="stat-strip admin-stats" aria-label="运营概览">
    <div class="stat-card"><span>订单数量</span><strong>{{vm.visibleStats.total}}</strong><small>笔记录</small></div>
    <div class="stat-card"><span>已支付金额</span><strong>¥{{vm.money(vm.visibleStats.paid_cents)}}</strong><small>当前可见订单</small></div>
    <div class="stat-card"><span>服务机构</span><strong>{{vm.visibleCatalog.sites.length}}</strong><small>已维护机构</small></div>
  </div>
  <nav class="workspace-nav" aria-label="运营工作台功能">
    <button v-for="s in ['机构','体检项目','套餐促销','发布时段','会员','知识库','客服']" :key="s" :disabled="vm.busy" @click="section=s" :class="{on:s===section}" :aria-current="s===section?'page':null">{{s}}</button>
  </nav>

  <div v-if="section==='机构'" class="admin-panel">
    <div class="panel admin-form-panel">
      <h2>机构资料</h2><p class="subtitle">新增或更新机构的服务地址。</p>
      <form class="field-grid" @submit.prevent="save('/admin/sites',site)">
        <label>机构名称<input v-model="site.name" required placeholder="输入机构名称"></label>
        <label>地址<input v-model="site.address" required placeholder="填写服务地址"></label>
        <button :disabled="vm.busy">保存机构</button>
      </form>
    </div>
    <div class="panel admin-list-panel">
      <div class="section-heading"><h2>已有机构</h2><span class="badge">{{vm.visibleCatalog.sites.length}} 家</span></div>
      <p v-if="!vm.visibleCatalog.sites.length" class="empty-state">暂无机构资料</p>
      <div class="admin-list"><div class="admin-row" v-for="s in vm.visibleCatalog.sites" :key="s.id"><p>{{s.name}} · {{s.address}}</p><button class="secondary-button" :disabled="vm.busy" type="button" @click="site={...s}">编辑</button></div></div>
    </div>
  </div>

  <div v-if="section==='体检项目'" class="admin-panel">
    <div class="panel admin-form-panel">
      <h2>体检项目</h2><p class="subtitle">维护基础检查项目及其服务说明。</p>
      <form class="field-grid" @submit.prevent="save('/admin/items',item)">
        <label>项目名称<input v-model="item.name" required placeholder="输入体检项目名称"></label>
        <label>服务说明<input v-model="item.description" required placeholder="填写检查内容说明"></label>
        <button :disabled="vm.busy">保存项目</button>
      </form>
    </div>
    <div class="panel admin-list-panel">
      <div class="section-heading"><h2>已有项目</h2><span class="badge">{{vm.visibleCatalog.items.length}} 项</span></div>
      <p v-if="!vm.visibleCatalog.items.length" class="empty-state">暂无体检项目</p>
      <div class="admin-list"><div class="admin-row" v-for="i in vm.visibleCatalog.items" :key="i.id"><div><strong>{{i.name}}</strong><p>{{i.description}}</p></div><button class="secondary-button" :disabled="vm.busy" type="button" @click="item={...i}">编辑</button></div></div>
    </div>
  </div>

  <div v-if="section==='套餐促销'" class="admin-panel">
    <div class="panel admin-form-panel">
      <h2>套餐编辑</h2><p class="subtitle">设置套餐说明、包含项目及活动优惠。</p>
      <form class="package-form field-grid" @submit.prevent="save('/admin/packages',pack)">
        <label>套餐名称<input v-model="pack.name" required placeholder="输入套餐名称"></label>
        <label>用途说明<input v-model="pack.description" required placeholder="填写适用场景"></label>
        <label>原价（分）<input type="number" min="0" v-model.number="pack.price"></label>
        <label>立减（分）<input type="number" min="0" v-model.number="pack.discount"></label>
        <fieldset class="checklist"><legend>包含的体检项目</legend><label v-for="i in vm.visibleCatalog.items" :key="i.id"><input type="checkbox" :value="i.id" v-model="pack.items">{{i.name}}</label></fieldset>
        <small class="subtle">价格单位为分，例如 9900 = ¥99.00。</small>
        <button :disabled="vm.busy">保存套餐</button>
      </form>
    </div>
    <div class="panel admin-list-panel">
      <div class="section-heading"><h2>已有套餐</h2><span class="badge">{{vm.visibleCatalog.packs.length}} 项</span></div>
      <p v-if="!vm.visibleCatalog.packs.length" class="empty-state">暂无体检套餐</p>
      <div class="admin-list"><div class="admin-row" v-for="p in vm.visibleCatalog.packs" :key="p.name"><div><strong>{{p.name}}</strong><p>{{p.description}}</p></div><span class="price">¥{{vm.money(p.price_cents-p.discount_cents)}}</span><button class="secondary-button" :disabled="vm.busy" type="button" @click="pack={name:p.name,price:p.price_cents,discount:p.discount_cents,description:p.description,items:p.items.map(i=>i.id)}">编辑</button></div></div>
    </div>
  </div>

  <div v-if="section==='发布时段'" class="admin-panel">
    <div class="panel admin-form-panel">
      <h2>发布新时段</h2><p class="subtitle">指定体检机构、套餐、日期和可预约名额。</p>
      <form class="field-grid" @submit.prevent="save('/admin/slots',slot)">
        <label>机构<select v-model.number="slot.site" required><option disabled :value="0">请选择机构</option><option v-for="s in vm.visibleCatalog.sites" :key="s.id" :value="s.id">{{s.name}}</option></select></label>
        <label>套餐<select v-model="slot.name" required><option disabled value="">请选择套餐</option><option v-for="p in vm.visibleCatalog.packs" :key="p.name">{{p.name}}</option></select></label>
        <label>日期<input type="date" v-model="slot.day" required></label>
        <label>时间<input type="time" v-model="slot.time" required></label>
        <label>总名额<input type="number" min="1" max="999" v-model.number="slot.capacity"></label>
        <button :disabled="vm.busy">发布</button>
      </form>
    </div>
    <div class="panel admin-list-panel">
      <div class="section-heading"><h2>已发布时段</h2><span class="badge">{{vm.visibleSlots.length}} 项</span></div>
      <p v-if="!vm.visibleSlots.length" class="empty-state">暂无排班记录</p>
      <div class="admin-list"><div class="admin-row" v-for="s in vm.visibleSlots" :key="s.id"><div><strong>{{s.package_name}}</strong><p>{{s.site_name}} · {{s.visit_day}} {{s.start_time}}</p></div><span class="badge">{{s.capacity-s.booked}} / {{s.capacity}} 个名额</span></div></div>
    </div>
  </div>

  <div v-if="section==='会员'" class="panel admin-panel">
    <div class="section-heading"><div><h2>会员管理</h2><p class="subtitle">调整会员等级和账号启用状态。</p></div><span class="badge">{{vm.visibleDesk.members.length}} 位</span></div>
    <p v-if="!vm.visibleDesk.members.length" class="empty-state">暂无会员记录</p>
    <div class="admin-list">
      <article v-for="m in vm.visibleDesk.members" :key="m.username" class="admin-row member-row"><div><strong>{{m.username}}</strong><p class="subtle">{{m.enabled?'已启用':'已停用'}}</p></div><select v-model="m.tier" aria-label="会员等级"><option>普通</option><option>优享</option></select><label class="switch-label"><input type="checkbox" v-model="m.enabled" :true-value="1" :false-value="0">启用账号</label><button :disabled="vm.busy" @click="save('/admin/members',{...m,enabled:!!m.enabled})">保存会员</button></article>
    </div>
  </div>

  <div v-if="section==='知识库'" class="admin-panel">
    <div class="panel admin-form-panel">
      <h2>业务知识库</h2><p class="subtitle">管理 AI 预约助手引用的业务规则。修订会生成新的规则版本。</p>
      <form class="field-grid" @submit.prevent="save('/admin/documents',doc)">
        <label>导入文本<input type="file" accept=".txt,.md" @change="importDoc"></label>
        <label>标题<input v-model="doc.title" required placeholder="填写规则标题"></label>
        <label class="full-field">正文<textarea v-model="doc.body" rows="5" required placeholder="填写业务服务规则"></textarea></label>
        <button :disabled="vm.busy">发布新版本</button>
      </form>
    </div>
    <div class="panel admin-list-panel">
      <div class="section-heading"><h2>已发布文档</h2><span class="badge">{{vm.visibleDesk.docs.length}} 条</span></div>
      <p v-if="!vm.visibleDesk.docs.length" class="empty-state">暂无知识库文档</p>
      <div class="document-grid">
        <article v-for="d in vm.visibleDesk.docs" :key="d.id || d.title" class="document-card panel">
          <div class="card-top"><strong>{{d.title}}</strong><small class="version-badge badge">版本 {{d.version_no}}</small></div>
          <p>{{d.body}}</p><button class="secondary-button" :disabled="vm.busy" @click="doc={title:d.title,body:d.body}">修订</button>
        </article>
      </div>
    </div>
  </div>

  <div v-if="section==='客服'" class="admin-panel">
    <div class="section-heading"><div><h2>客服工单</h2><p class="subtitle">查看会员的服务咨询并提交回复。</p></div><span class="badge">{{vm.visibleDesk.tickets.length}} 条</span></div>
    <p v-if="!vm.visibleDesk.tickets.length" class="panel empty-state">暂无客服工单</p>
    <div class="grid card-grid">
      <article v-for="t in vm.visibleDesk.tickets" :key="t.id" class="panel ticket-card">
        <div class="card-top"><strong>{{t.username}}</strong><span class="badge" :class="t.reply?'badge-success':'badge-muted'">{{t.reply?'已回复':'待回复'}}</span></div>
        <p>{{t.question}}</p><p v-if="t.reply" class="ticket-reply">{{t.reply}}</p>
        <input v-model="reply[t.id]" placeholder="客服答复" aria-label="客服答复"><button :disabled="vm.busy" @click="save('/admin/tickets/'+t.id,{text:reply[t.id]})">提交回复</button>
      </article>
    </div>
  </div>
</section>
<section v-else class="content-section member-inbox">
  <div class="section-heading"><div><p class="eyebrow">在线服务</p><h1>消息中心</h1><p class="subtitle">提交服务咨询，并在这里查看回复与业务进度。</p></div></div>
  <div class="panel inbox-compose">
    <h2>联系服务人员</h2><form @submit.prevent="save('/tickets',{text:message})"><label>人工客服<textarea v-model="message" required placeholder="请描述您遇到的预约或服务问题"></textarea></label><button :disabled="vm.busy">提交工单</button></form>
  </div>
  <div class="section-heading"><h2>我的客服工单</h2><span class="badge">{{(vm.inbox.tickets||[]).length}} 条</span></div>
  <p v-if="!(vm.inbox.tickets||[]).length" class="panel empty-state">暂无客服工单</p>
  <div class="grid card-grid"><article v-for="t in vm.inbox.tickets" :key="t.id" class="panel ticket-card"><span class="badge" :class="t.reply?'badge-success':'badge-muted'">{{t.reply?'已回复':'待回复'}}</span><strong>{{t.question}}</strong><p class="ticket-reply">{{t.reply||'等待客服回复'}}</p></article></div>
  <div class="panel message-list">
    <h2>业务消息</h2><p v-if="!(vm.inbox.events||[]).length" class="empty-state">暂无业务消息</p><p v-for="(e,i) in vm.inbox.events" :key="i">{{e.created_at}} · {{e.details}}</p>
  </div>
</section>`};

