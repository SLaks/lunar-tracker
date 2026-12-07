const rt="modulepreload",nt=function(i,e){return new URL(i,e).href},Pe={},at=function(e,t,s){let r=Promise.resolve();if(t&&t.length>0){let a=function(d){return Promise.all(d.map(c=>Promise.resolve(c).then(m=>({status:"fulfilled",value:m}),m=>({status:"rejected",reason:m}))))};const l=document.getElementsByTagName("link"),o=document.querySelector("meta[property=csp-nonce]"),u=(o==null?void 0:o.nonce)||(o==null?void 0:o.getAttribute("nonce"));r=a(t.map(d=>{if(d=nt(d,s),d in Pe)return;Pe[d]=!0;const c=d.endsWith(".css"),m=c?'[rel="stylesheet"]':"";if(!!s)for(let S=l.length-1;S>=0;S--){const Z=l[S];if(Z.href===d&&(!c||Z.rel==="stylesheet"))return}else if(document.querySelector(`link[href="${d}"]${m}`))return;const w=document.createElement("link");if(w.rel=c?"stylesheet":rt,c||(w.as="script"),w.crossOrigin="",w.href=d,u&&w.setAttribute("nonce",u),document.head.appendChild(w),c)return new Promise((S,Z)=>{w.addEventListener("load",S),w.addEventListener("error",()=>Z(new Error(`Unable to preload CSS for ${d}`)))})}))}function n(a){const l=new Event("vite:preloadError",{cancelable:!0});if(l.payload=a,window.dispatchEvent(l),!l.defaultPrevented)throw a}return r.then(a=>{for(const l of a||[])l.status==="rejected"&&n(l.reason);return e().catch(n)})};/**
 * @license
 * Copyright 2019 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const ee=globalThis,we=ee.ShadowRoot&&(ee.ShadyCSS===void 0||ee.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,$e=Symbol(),Ee=new WeakMap;class Fe{constructor(e,t,s){if(this._$cssResult$=!0,s!==$e)throw new Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=e,this._strings=t}get styleSheet(){let e=this._styleSheet;const t=this._strings;if(we&&e===void 0){const s=t!==void 0&&t.length===1;s&&(e=Ee.get(t)),e===void 0&&((this._styleSheet=e=new CSSStyleSheet).replaceSync(this.cssText),s&&Ee.set(t,e))}return e}toString(){return this.cssText}}const ot=i=>{if(i._$cssResult$===!0)return i.cssText;if(typeof i=="number")return i;throw new Error(`Value passed to 'css' function must be a 'css' function result: ${i}. Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.`)},lt=i=>new Fe(typeof i=="string"?i:String(i),void 0,$e),je=(i,...e)=>{const t=i.length===1?i[0]:e.reduce((s,r,n)=>s+ot(r)+i[n+1],i[0]);return new Fe(t,i,$e)},dt=(i,e)=>{if(we)i.adoptedStyleSheets=e.map(t=>t instanceof CSSStyleSheet?t:t.styleSheet);else for(const t of e){const s=document.createElement("style"),r=ee.litNonce;r!==void 0&&s.setAttribute("nonce",r),s.textContent=t.cssText,i.appendChild(s)}},ct=i=>{let e="";for(const t of i.cssRules)e+=t.cssText;return lt(e)},Te=we?i=>i:i=>i instanceof CSSStyleSheet?ct(i):i;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const{is:ut,defineProperty:ht,getOwnPropertyDescriptor:ke,getOwnPropertyNames:pt,getOwnPropertySymbols:mt,getPrototypeOf:Me}=Object,_=globalThis;let x;const Ne=_.trustedTypes,ft=Ne?Ne.emptyScript:"",te=_.reactiveElementPolyfillSupportDevMode;_.litIssuedWarnings??(_.litIssuedWarnings=new Set),x=(i,e)=>{e+=` See https://lit.dev/msg/${i} for more information.`,!_.litIssuedWarnings.has(e)&&!_.litIssuedWarnings.has(i)&&(console.warn(e),_.litIssuedWarnings.add(e))},queueMicrotask(()=>{var i;x("dev-mode","Lit is in dev mode. Not recommended for production!"),(i=_.ShadyDOM)!=null&&i.inUse&&te===void 0&&x("polyfill-support-missing","Shadow DOM is being polyfilled via `ShadyDOM` but the `polyfill-support` module has not been loaded.")});const ce=i=>{_.emitLitDebugLogEvents&&_.dispatchEvent(new CustomEvent("lit-debug",{detail:i}))},U=(i,e)=>i,se={toAttribute(i,e){switch(e){case Boolean:i=i?ft:null;break;case Object:case Array:i=i==null?i:JSON.stringify(i);break}return i},fromAttribute(i,e){let t=i;switch(e){case Boolean:t=i!==null;break;case Number:t=i===null?null:Number(i);break;case Object:case Array:try{t=JSON.parse(i)}catch{t=null}break}return t}},xe=(i,e)=>!ut(i,e),Ae={attribute:!0,type:String,converter:se,reflect:!1,useDefault:!1,hasChanged:xe};Symbol.metadata??(Symbol.metadata=Symbol("metadata"));_.litPropertyMetadata??(_.litPropertyMetadata=new WeakMap);class P extends HTMLElement{static addInitializer(e){this.__prepare(),(this._initializers??(this._initializers=[])).push(e)}static get observedAttributes(){return this.finalize(),this.__attributeToPropertyMap&&[...this.__attributeToPropertyMap.keys()]}static createProperty(e,t=Ae){if(t.state&&(t.attribute=!1),this.__prepare(),this.prototype.hasOwnProperty(e)&&(t=Object.create(t),t.wrapped=!0),this.elementProperties.set(e,t),!t.noAccessor){const s=Symbol.for(`${String(e)} (@property() cache)`),r=this.getPropertyDescriptor(e,s,t);r!==void 0&&ht(this.prototype,e,r)}}static getPropertyDescriptor(e,t,s){const{get:r,set:n}=ke(this.prototype,e)??{get(){return this[t]},set(a){this[t]=a}};if(r==null){if("value"in(ke(this.prototype,e)??{}))throw new Error(`Field ${JSON.stringify(String(e))} on ${this.name} was declared as a reactive property but it's actually declared as a value on the prototype. Usually this is due to using @property or @state on a method.`);x("reactive-property-without-getter",`Field ${JSON.stringify(String(e))} on ${this.name} was declared as a reactive property but it does not have a getter. This will be an error in a future version of Lit.`)}return{get:r,set(a){const l=r==null?void 0:r.call(this);n==null||n.call(this,a),this.requestUpdate(e,l,s)},configurable:!0,enumerable:!0}}static getPropertyOptions(e){return this.elementProperties.get(e)??Ae}static __prepare(){if(this.hasOwnProperty(U("elementProperties")))return;const e=Me(this);e.finalize(),e._initializers!==void 0&&(this._initializers=[...e._initializers]),this.elementProperties=new Map(e.elementProperties)}static finalize(){if(this.hasOwnProperty(U("finalized")))return;if(this.finalized=!0,this.__prepare(),this.hasOwnProperty(U("properties"))){const t=this.properties,s=[...pt(t),...mt(t)];for(const r of s)this.createProperty(r,t[r])}const e=this[Symbol.metadata];if(e!==null){const t=litPropertyMetadata.get(e);if(t!==void 0)for(const[s,r]of t)this.elementProperties.set(s,r)}this.__attributeToPropertyMap=new Map;for(const[t,s]of this.elementProperties){const r=this.__attributeNameForProperty(t,s);r!==void 0&&this.__attributeToPropertyMap.set(r,t)}this.elementStyles=this.finalizeStyles(this.styles),this.hasOwnProperty("createProperty")&&x("no-override-create-property","Overriding ReactiveElement.createProperty() is deprecated. The override will not be called with standard decorators"),this.hasOwnProperty("getPropertyDescriptor")&&x("no-override-get-property-descriptor","Overriding ReactiveElement.getPropertyDescriptor() is deprecated. The override will not be called with standard decorators")}static finalizeStyles(e){const t=[];if(Array.isArray(e)){const s=new Set(e.flat(1/0).reverse());for(const r of s)t.unshift(Te(r))}else e!==void 0&&t.push(Te(e));return t}static __attributeNameForProperty(e,t){const s=t.attribute;return s===!1?void 0:typeof s=="string"?s:typeof e=="string"?e.toLowerCase():void 0}constructor(){super(),this.__instanceProperties=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this.__reflectingProperty=null,this.__initialize()}__initialize(){var e;this.__updatePromise=new Promise(t=>this.enableUpdating=t),this._$changedProperties=new Map,this.__saveInstanceProperties(),this.requestUpdate(),(e=this.constructor._initializers)==null||e.forEach(t=>t(this))}addController(e){var t;(this.__controllers??(this.__controllers=new Set)).add(e),this.renderRoot!==void 0&&this.isConnected&&((t=e.hostConnected)==null||t.call(e))}removeController(e){var t;(t=this.__controllers)==null||t.delete(e)}__saveInstanceProperties(){const e=new Map,t=this.constructor.elementProperties;for(const s of t.keys())this.hasOwnProperty(s)&&(e.set(s,this[s]),delete this[s]);e.size>0&&(this.__instanceProperties=e)}createRenderRoot(){const e=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return dt(e,this.constructor.elementStyles),e}connectedCallback(){var e;this.renderRoot??(this.renderRoot=this.createRenderRoot()),this.enableUpdating(!0),(e=this.__controllers)==null||e.forEach(t=>{var s;return(s=t.hostConnected)==null?void 0:s.call(t)})}enableUpdating(e){}disconnectedCallback(){var e;(e=this.__controllers)==null||e.forEach(t=>{var s;return(s=t.hostDisconnected)==null?void 0:s.call(t)})}attributeChangedCallback(e,t,s){this._$attributeToProperty(e,s)}__propertyToAttribute(e,t){var a;const r=this.constructor.elementProperties.get(e),n=this.constructor.__attributeNameForProperty(e,r);if(n!==void 0&&r.reflect===!0){const o=(((a=r.converter)==null?void 0:a.toAttribute)!==void 0?r.converter:se).toAttribute(t,r.type);this.constructor.enabledWarnings.includes("migration")&&o===void 0&&x("undefined-attribute-value",`The attribute value for the ${e} property is undefined on element ${this.localName}. The attribute will be removed, but in the previous version of \`ReactiveElement\`, the attribute would not have changed.`),this.__reflectingProperty=e,o==null?this.removeAttribute(n):this.setAttribute(n,o),this.__reflectingProperty=null}}_$attributeToProperty(e,t){var n,a;const s=this.constructor,r=s.__attributeToPropertyMap.get(e);if(r!==void 0&&this.__reflectingProperty!==r){const l=s.getPropertyOptions(r),o=typeof l.converter=="function"?{fromAttribute:l.converter}:((n=l.converter)==null?void 0:n.fromAttribute)!==void 0?l.converter:se;this.__reflectingProperty=r;const u=o.fromAttribute(t,l.type);this[r]=u??((a=this.__defaultValues)==null?void 0:a.get(r))??u,this.__reflectingProperty=null}}requestUpdate(e,t,s,r=!1,n){var a;if(e!==void 0){e instanceof Event&&x("","The requestUpdate() method was called with an Event as the property name. This is probably a mistake caused by binding this.requestUpdate as an event listener. Instead bind a function that will call it with no arguments: () => this.requestUpdate()");const l=this.constructor;if(r===!1&&(n=this[e]),s??(s=l.getPropertyOptions(e)),(s.hasChanged??xe)(n,t)||s.useDefault&&s.reflect&&n===((a=this.__defaultValues)==null?void 0:a.get(e))&&!this.hasAttribute(l.__attributeNameForProperty(e,s)))this._$changeProperty(e,t,s);else return}this.isUpdatePending===!1&&(this.__updatePromise=this.__enqueueUpdate())}_$changeProperty(e,t,{useDefault:s,reflect:r,wrapped:n},a){s&&!(this.__defaultValues??(this.__defaultValues=new Map)).has(e)&&(this.__defaultValues.set(e,a??t??this[e]),n!==!0||a!==void 0)||(this._$changedProperties.has(e)||(!this.hasUpdated&&!s&&(t=void 0),this._$changedProperties.set(e,t)),r===!0&&this.__reflectingProperty!==e&&(this.__reflectingProperties??(this.__reflectingProperties=new Set)).add(e))}async __enqueueUpdate(){this.isUpdatePending=!0;try{await this.__updatePromise}catch(t){Promise.reject(t)}const e=this.scheduleUpdate();return e!=null&&await e,!this.isUpdatePending}scheduleUpdate(){const e=this.performUpdate();return this.constructor.enabledWarnings.includes("async-perform-update")&&typeof(e==null?void 0:e.then)=="function"&&x("async-perform-update",`Element ${this.localName} returned a Promise from performUpdate(). This behavior is deprecated and will be removed in a future version of ReactiveElement.`),e}performUpdate(){var s;if(!this.isUpdatePending)return;if(ce==null||ce({kind:"update"}),!this.hasUpdated){this.renderRoot??(this.renderRoot=this.createRenderRoot());{const a=[...this.constructor.elementProperties.keys()].filter(l=>this.hasOwnProperty(l)&&l in Me(this));if(a.length)throw new Error(`The following properties on element ${this.localName} will not trigger updates as expected because they are set using class fields: ${a.join(", ")}. Native class fields and some compiled output will overwrite accessors used for detecting changes. See https://lit.dev/msg/class-field-shadowing for more information.`)}if(this.__instanceProperties){for(const[n,a]of this.__instanceProperties)this[n]=a;this.__instanceProperties=void 0}const r=this.constructor.elementProperties;if(r.size>0)for(const[n,a]of r){const{wrapped:l}=a,o=this[n];l===!0&&!this._$changedProperties.has(n)&&o!==void 0&&this._$changeProperty(n,void 0,a,o)}}let e=!1;const t=this._$changedProperties;try{e=this.shouldUpdate(t),e?(this.willUpdate(t),(s=this.__controllers)==null||s.forEach(r=>{var n;return(n=r.hostUpdate)==null?void 0:n.call(r)}),this.update(t)):this.__markUpdated()}catch(r){throw e=!1,this.__markUpdated(),r}e&&this._$didUpdate(t)}willUpdate(e){}_$didUpdate(e){var t;(t=this.__controllers)==null||t.forEach(s=>{var r;return(r=s.hostUpdated)==null?void 0:r.call(s)}),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(e)),this.updated(e),this.isUpdatePending&&this.constructor.enabledWarnings.includes("change-in-update")&&x("change-in-update",`Element ${this.localName} scheduled an update (generally because a property was set) after an update completed, causing a new update to be scheduled. This is inefficient and should be avoided unless the next update can only be scheduled as a side effect of the previous update.`)}__markUpdated(){this._$changedProperties=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this.__updatePromise}shouldUpdate(e){return!0}update(e){this.__reflectingProperties&&(this.__reflectingProperties=this.__reflectingProperties.forEach(t=>this.__propertyToAttribute(t,this[t]))),this.__markUpdated()}updated(e){}firstUpdated(e){}}P.elementStyles=[];P.shadowRootOptions={mode:"open"};P[U("elementProperties")]=new Map;P[U("finalized")]=new Map;te==null||te({ReactiveElement:P});{P.enabledWarnings=["change-in-update","async-perform-update"];const i=function(e){e.hasOwnProperty(U("enabledWarnings"))||(e.enabledWarnings=e.enabledWarnings.slice())};P.enableWarning=function(e){i(this),this.enabledWarnings.includes(e)||this.enabledWarnings.push(e)},P.disableWarning=function(e){i(this);const t=this.enabledWarnings.indexOf(e);t>=0&&this.enabledWarnings.splice(t,1)}}(_.reactiveElementVersions??(_.reactiveElementVersions=[])).push("2.1.2");_.reactiveElementVersions.length>1&&queueMicrotask(()=>{x("multiple-versions","Multiple versions of Lit loaded. Loading multiple versions is not recommended.")});/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const y=globalThis,h=i=>{y.emitLitDebugLogEvents&&y.dispatchEvent(new CustomEvent("lit-debug",{detail:i}))};let gt=0,q;y.litIssuedWarnings??(y.litIssuedWarnings=new Set),q=(i,e)=>{e+=i?` See https://lit.dev/msg/${i} for more information.`:"",!y.litIssuedWarnings.has(e)&&!y.litIssuedWarnings.has(i)&&(console.warn(e),y.litIssuedWarnings.add(e))},queueMicrotask(()=>{q("dev-mode","Lit is in dev mode. Not recommended for production!")});var Ve,He;const $=(Ve=y.ShadyDOM)!=null&&Ve.inUse&&((He=y.ShadyDOM)==null?void 0:He.noPatch)===!0?y.ShadyDOM.wrap:i=>i,re=y.trustedTypes,Le=re?re.createPolicy("lit-html",{createHTML:i=>i}):void 0,_t=i=>i,le=(i,e,t)=>_t,yt=i=>{if(O!==le)throw new Error("Attempted to overwrite existing lit-html security policy. setSanitizeDOMValueFactory should be called at most once.");O=i},bt=()=>{O=le},_e=(i,e,t)=>O(i,e,t),Be="$lit$",C=`lit$${Math.random().toFixed(9).slice(2)}$`,qe="?"+C,wt=`<${qe}>`,R=document,G=()=>R.createComment(""),J=i=>i===null||typeof i!="object"&&typeof i!="function",ve=Array.isArray,$t=i=>ve(i)||typeof(i==null?void 0:i[Symbol.iterator])=="function",ue=`[ 	
\f\r]`,xt=`[^ 	
\f\r"'\`<>=]`,vt=`[^\\s"'>=/]`,F=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,ze=1,he=2,St=3,Re=/-->/g,Oe=/>/g,A=new RegExp(`>|${ue}(?:(${vt}+)(${ue}*=${ue}*(?:${xt}|("|')|))|$)`,"g"),Ct=0,De=1,Pt=2,Ue=3,pe=/'/g,me=/"/g,Ge=/^(?:script|style|textarea|title)$/i,Et=1,ye=2,be=3,Se=1,ne=2,Tt=3,kt=4,Mt=5,Ce=6,Nt=7,At=i=>(e,...t)=>(e.some(s=>s===void 0)&&console.warn(`Some template strings are undefined.
This is probably caused by illegal octal escape sequences.`),t.some(s=>s==null?void 0:s._$litStatic$)&&q("",`Static values 'literal' or 'unsafeStatic' cannot be used as values to non-static templates.
Please use the static 'html' tag function. See https://lit.dev/docs/templates/expressions/#static-expressions`),{_$litType$:i,strings:e,values:t}),p=At(Et),V=Symbol.for("lit-noChange"),g=Symbol.for("lit-nothing"),Ie=new WeakMap,z=R.createTreeWalker(R,129);let O=le;function Je(i,e){if(!ve(i)||!i.hasOwnProperty("raw")){let t="invalid template strings array";throw t=`
          Internal Error: expected template strings to be an array
          with a 'raw' field. Faking a template strings array by
          calling html or svg like an ordinary function is effectively
          the same as calling unsafeHtml and can lead to major security
          issues, e.g. opening your code up to XSS attacks.
          If you're using the html or svg tagged template functions normally
          and still seeing this error, please file a bug at
          https://github.com/lit/lit/issues/new?template=bug_report.md
          and include information about your build tooling, if any.
        `.trim().replace(/\n */g,`
`),new Error(t)}return Le!==void 0?Le.createHTML(e):e}const Lt=(i,e)=>{const t=i.length-1,s=[];let r=e===ye?"<svg>":e===be?"<math>":"",n,a=F;for(let o=0;o<t;o++){const u=i[o];let d=-1,c,m=0,f;for(;m<u.length&&(a.lastIndex=m,f=a.exec(u),f!==null);)if(m=a.lastIndex,a===F){if(f[ze]==="!--")a=Re;else if(f[ze]!==void 0)a=Oe;else if(f[he]!==void 0)Ge.test(f[he])&&(n=new RegExp(`</${f[he]}`,"g")),a=A;else if(f[St]!==void 0)throw new Error("Bindings in tag names are not supported. Please use static templates instead. See https://lit.dev/docs/templates/expressions/#static-expressions")}else a===A?f[Ct]===">"?(a=n??F,d=-1):f[De]===void 0?d=-2:(d=a.lastIndex-f[Pt].length,c=f[De],a=f[Ue]===void 0?A:f[Ue]==='"'?me:pe):a===me||a===pe?a=A:a===Re||a===Oe?a=F:(a=A,n=void 0);console.assert(d===-1||a===A||a===pe||a===me,"unexpected parse state B");const w=a===A&&i[o+1].startsWith("/>")?" ":"";r+=a===F?u+wt:d>=0?(s.push(c),u.slice(0,d)+Be+u.slice(d)+C+w):u+C+(d===-2?o:w)}const l=r+(i[t]||"<?>")+(e===ye?"</svg>":e===be?"</math>":"");return[Je(i,l),s]};class Y{constructor({strings:e,["_$litType$"]:t},s){this.parts=[];let r,n=0,a=0;const l=e.length-1,o=this.parts,[u,d]=Lt(e,t);if(this.el=Y.createElement(u,s),z.currentNode=this.el.content,t===ye||t===be){const c=this.el.content.firstChild;c.replaceWith(...c.childNodes)}for(;(r=z.nextNode())!==null&&o.length<l;){if(r.nodeType===1){{const c=r.localName;if(/^(?:textarea|template)$/i.test(c)&&r.innerHTML.includes(C)){const m=`Expressions are not supported inside \`${c}\` elements. See https://lit.dev/msg/expression-in-${c} for more information.`;if(c==="template")throw new Error(m);q("",m)}}if(r.hasAttributes())for(const c of r.getAttributeNames())if(c.endsWith(Be)){const m=d[a++],w=r.getAttribute(c).split(C),S=/([.?@])?(.*)/.exec(m);o.push({type:Se,index:n,name:S[2],strings:w,ctor:S[1]==="."?Rt:S[1]==="?"?Ot:S[1]==="@"?Dt:de}),r.removeAttribute(c)}else c.startsWith(C)&&(o.push({type:Ce,index:n}),r.removeAttribute(c));if(Ge.test(r.tagName)){const c=r.textContent.split(C),m=c.length-1;if(m>0){r.textContent=re?re.emptyScript:"";for(let f=0;f<m;f++)r.append(c[f],G()),z.nextNode(),o.push({type:ne,index:++n});r.append(c[m],G())}}}else if(r.nodeType===8)if(r.data===qe)o.push({type:ne,index:n});else{let m=-1;for(;(m=r.data.indexOf(C,m+1))!==-1;)o.push({type:Nt,index:n}),m+=C.length-1}n++}if(d.length!==a)throw new Error('Detected duplicate attribute bindings. This occurs if your template has duplicate attributes on an element tag. For example "<input ?disabled=${true} ?disabled=${false}>" contains a duplicate "disabled" attribute. The error was detected in the following template: \n`'+e.join("${...}")+"`");h&&h({kind:"template prep",template:this,clonableTemplate:this.el,parts:this.parts,strings:e})}static createElement(e,t){const s=R.createElement("template");return s.innerHTML=e,s}}function H(i,e,t=i,s){var a,l;if(e===V)return e;let r=s!==void 0?(a=t.__directives)==null?void 0:a[s]:t.__directive;const n=J(e)?void 0:e._$litDirective$;return(r==null?void 0:r.constructor)!==n&&((l=r==null?void 0:r._$notifyDirectiveConnectionChanged)==null||l.call(r,!1),n===void 0?r=void 0:(r=new n(i),r._$initialize(i,t,s)),s!==void 0?(t.__directives??(t.__directives=[]))[s]=r:t.__directive=r),r!==void 0&&(e=H(i,r._$resolve(i,e.values),r,s)),e}class zt{constructor(e,t){this._$parts=[],this._$disconnectableChildren=void 0,this._$template=e,this._$parent=t}get parentNode(){return this._$parent.parentNode}get _$isConnected(){return this._$parent._$isConnected}_clone(e){const{el:{content:t},parts:s}=this._$template,r=((e==null?void 0:e.creationScope)??R).importNode(t,!0);z.currentNode=r;let n=z.nextNode(),a=0,l=0,o=s[0];for(;o!==void 0;){if(a===o.index){let u;o.type===ne?u=new Q(n,n.nextSibling,this,e):o.type===Se?u=new o.ctor(n,o.name,o.strings,this,e):o.type===Ce&&(u=new Ut(n,this,e)),this._$parts.push(u),o=s[++l]}a!==(o==null?void 0:o.index)&&(n=z.nextNode(),a++)}return z.currentNode=R,r}_update(e){let t=0;for(const s of this._$parts)s!==void 0&&(h&&h({kind:"set part",part:s,value:e[t],valueIndex:t,values:e,templateInstance:this}),s.strings!==void 0?(s._$setValue(e,s,t),t+=s.strings.length-2):s._$setValue(e[t])),t++}}class Q{get _$isConnected(){var e;return((e=this._$parent)==null?void 0:e._$isConnected)??this.__isConnected}constructor(e,t,s,r){this.type=ne,this._$committedValue=g,this._$disconnectableChildren=void 0,this._$startNode=e,this._$endNode=t,this._$parent=s,this.options=r,this.__isConnected=(r==null?void 0:r.isConnected)??!0,this._textSanitizer=void 0}get parentNode(){let e=$(this._$startNode).parentNode;const t=this._$parent;return t!==void 0&&(e==null?void 0:e.nodeType)===11&&(e=t.parentNode),e}get startNode(){return this._$startNode}get endNode(){return this._$endNode}_$setValue(e,t=this){var s;if(this.parentNode===null)throw new Error("This `ChildPart` has no `parentNode` and therefore cannot accept a value. This likely means the element containing the part was manipulated in an unsupported way outside of Lit's control such that the part's marker nodes were ejected from DOM. For example, setting the element's `innerHTML` or `textContent` can do this.");if(e=H(this,e,t),J(e))e===g||e==null||e===""?(this._$committedValue!==g&&(h&&h({kind:"commit nothing to child",start:this._$startNode,end:this._$endNode,parent:this._$parent,options:this.options}),this._$clear()),this._$committedValue=g):e!==this._$committedValue&&e!==V&&this._commitText(e);else if(e._$litType$!==void 0)this._commitTemplateResult(e);else if(e.nodeType!==void 0){if(((s=this.options)==null?void 0:s.host)===e){this._commitText("[probable mistake: rendered a template's host in itself (commonly caused by writing ${this} in a template]"),console.warn("Attempted to render the template host",e,"inside itself. This is almost always a mistake, and in dev mode ","we render some warning text. In production however, we'll ","render it, which will usually result in an error, and sometimes ","in the element disappearing from the DOM.");return}this._commitNode(e)}else $t(e)?this._commitIterable(e):this._commitText(e)}_insert(e){return $($(this._$startNode).parentNode).insertBefore(e,this._$endNode)}_commitNode(e){var t;if(this._$committedValue!==e){if(this._$clear(),O!==le){const s=(t=this._$startNode.parentNode)==null?void 0:t.nodeName;if(s==="STYLE"||s==="SCRIPT"){let r="Forbidden";throw s==="STYLE"?r="Lit does not support binding inside style nodes. This is a security risk, as style injection attacks can exfiltrate data and spoof UIs. Consider instead using css`...` literals to compose styles, and do dynamic styling with css custom properties, ::parts, <slot>s, and by mutating the DOM rather than stylesheets.":r="Lit does not support binding inside script nodes. This is a security risk, as it could allow arbitrary code execution.",new Error(r)}}h&&h({kind:"commit node",start:this._$startNode,parent:this._$parent,value:e,options:this.options}),this._$committedValue=this._insert(e)}}_commitText(e){if(this._$committedValue!==g&&J(this._$committedValue)){const t=$(this._$startNode).nextSibling;this._textSanitizer===void 0&&(this._textSanitizer=_e(t,"data","property")),e=this._textSanitizer(e),h&&h({kind:"commit text",node:t,value:e,options:this.options}),t.data=e}else{const t=R.createTextNode("");this._commitNode(t),this._textSanitizer===void 0&&(this._textSanitizer=_e(t,"data","property")),e=this._textSanitizer(e),h&&h({kind:"commit text",node:t,value:e,options:this.options}),t.data=e}this._$committedValue=e}_commitTemplateResult(e){var n;const{values:t,["_$litType$"]:s}=e,r=typeof s=="number"?this._$getTemplate(e):(s.el===void 0&&(s.el=Y.createElement(Je(s.h,s.h[0]),this.options)),s);if(((n=this._$committedValue)==null?void 0:n._$template)===r)h&&h({kind:"template updating",template:r,instance:this._$committedValue,parts:this._$committedValue._$parts,options:this.options,values:t}),this._$committedValue._update(t);else{const a=new zt(r,this),l=a._clone(this.options);h&&h({kind:"template instantiated",template:r,instance:a,parts:a._$parts,options:this.options,fragment:l,values:t}),a._update(t),h&&h({kind:"template instantiated and updated",template:r,instance:a,parts:a._$parts,options:this.options,fragment:l,values:t}),this._commitNode(l),this._$committedValue=a}}_$getTemplate(e){let t=Ie.get(e.strings);return t===void 0&&Ie.set(e.strings,t=new Y(e)),t}_commitIterable(e){ve(this._$committedValue)||(this._$committedValue=[],this._$clear());const t=this._$committedValue;let s=0,r;for(const n of e)s===t.length?t.push(r=new Q(this._insert(G()),this._insert(G()),this,this.options)):r=t[s],r._$setValue(n),s++;s<t.length&&(this._$clear(r&&$(r._$endNode).nextSibling,s),t.length=s)}_$clear(e=$(this._$startNode).nextSibling,t){var s;for((s=this._$notifyConnectionChanged)==null||s.call(this,!1,!0,t);e!==this._$endNode;){const r=$(e).nextSibling;$(e).remove(),e=r}}setConnected(e){var t;if(this._$parent===void 0)this.__isConnected=e,(t=this._$notifyConnectionChanged)==null||t.call(this,e);else throw new Error("part.setConnected() may only be called on a RootPart returned from render().")}}class de{get tagName(){return this.element.tagName}get _$isConnected(){return this._$parent._$isConnected}constructor(e,t,s,r,n){this.type=Se,this._$committedValue=g,this._$disconnectableChildren=void 0,this.element=e,this.name=t,this._$parent=r,this.options=n,s.length>2||s[0]!==""||s[1]!==""?(this._$committedValue=new Array(s.length-1).fill(new String),this.strings=s):this._$committedValue=g,this._sanitizer=void 0}_$setValue(e,t=this,s,r){const n=this.strings;let a=!1;if(n===void 0)e=H(this,e,t,0),a=!J(e)||e!==this._$committedValue&&e!==V,a&&(this._$committedValue=e);else{const l=e;e=n[0];let o,u;for(o=0;o<n.length-1;o++)u=H(this,l[s+o],t,o),u===V&&(u=this._$committedValue[o]),a||(a=!J(u)||u!==this._$committedValue[o]),u===g?e=g:e!==g&&(e+=(u??"")+n[o+1]),this._$committedValue[o]=u}a&&!r&&this._commitValue(e)}_commitValue(e){e===g?$(this.element).removeAttribute(this.name):(this._sanitizer===void 0&&(this._sanitizer=O(this.element,this.name,"attribute")),e=this._sanitizer(e??""),h&&h({kind:"commit attribute",element:this.element,name:this.name,value:e,options:this.options}),$(this.element).setAttribute(this.name,e??""))}}class Rt extends de{constructor(){super(...arguments),this.type=Tt}_commitValue(e){this._sanitizer===void 0&&(this._sanitizer=O(this.element,this.name,"property")),e=this._sanitizer(e),h&&h({kind:"commit property",element:this.element,name:this.name,value:e,options:this.options}),this.element[this.name]=e===g?void 0:e}}class Ot extends de{constructor(){super(...arguments),this.type=kt}_commitValue(e){h&&h({kind:"commit boolean attribute",element:this.element,name:this.name,value:!!(e&&e!==g),options:this.options}),$(this.element).toggleAttribute(this.name,!!e&&e!==g)}}class Dt extends de{constructor(e,t,s,r,n){if(super(e,t,s,r,n),this.type=Mt,this.strings!==void 0)throw new Error(`A \`<${e.localName}>\` has a \`@${t}=...\` listener with invalid content. Event listeners in templates must have exactly one expression and no surrounding text.`)}_$setValue(e,t=this){if(e=H(this,e,t,0)??g,e===V)return;const s=this._$committedValue,r=e===g&&s!==g||e.capture!==s.capture||e.once!==s.once||e.passive!==s.passive,n=e!==g&&(s===g||r);h&&h({kind:"commit event listener",element:this.element,name:this.name,value:e,options:this.options,removeListener:r,addListener:n,oldListener:s}),r&&this.element.removeEventListener(this.name,this,s),n&&this.element.addEventListener(this.name,this,e),this._$committedValue=e}handleEvent(e){var t;typeof this._$committedValue=="function"?this._$committedValue.call(((t=this.options)==null?void 0:t.host)??this.element,e):this._$committedValue.handleEvent(e)}}class Ut{constructor(e,t,s){this.element=e,this.type=Ce,this._$disconnectableChildren=void 0,this._$parent=t,this.options=s}get _$isConnected(){return this._$parent._$isConnected}_$setValue(e){h&&h({kind:"commit to element binding",element:this.element,value:e,options:this.options}),H(this,e)}}const fe=y.litHtmlPolyfillSupportDevMode;fe==null||fe(Y,Q);(y.litHtmlVersions??(y.litHtmlVersions=[])).push("3.3.3");y.litHtmlVersions.length>1&&queueMicrotask(()=>{q("multiple-versions","Multiple versions of Lit loaded. Loading multiple versions is not recommended.")});const ie=(i,e,t)=>{if(e==null)throw new TypeError(`The container to render into may not be ${e}`);const s=gt++,r=(t==null?void 0:t.renderBefore)??e;let n=r._$litPart$;if(h&&h({kind:"begin render",id:s,value:i,container:e,options:t,part:n}),n===void 0){const a=(t==null?void 0:t.renderBefore)??null;r._$litPart$=n=new Q(e.insertBefore(G(),a),a,void 0,t??{})}return n._$setValue(i),h&&h({kind:"end render",id:s,value:i,container:e,options:t,part:n}),n};ie.setSanitizer=yt,ie.createSanitizer=_e,ie._testOnlyClearSanitizerFactoryDoNotCallOrElse=bt;/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const It=(i,e)=>i,b=globalThis;let Ye;b.litIssuedWarnings??(b.litIssuedWarnings=new Set),Ye=(i,e)=>{e+=` See https://lit.dev/msg/${i} for more information.`,!b.litIssuedWarnings.has(e)&&!b.litIssuedWarnings.has(i)&&(console.warn(e),b.litIssuedWarnings.add(e))};class W extends P{constructor(){super(...arguments),this.renderOptions={host:this},this.__childPart=void 0}createRenderRoot(){var t;const e=super.createRenderRoot();return(t=this.renderOptions).renderBefore??(t.renderBefore=e.firstChild),e}update(e){const t=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(e),this.__childPart=ie(t,this.renderRoot,this.renderOptions)}connectedCallback(){var e;super.connectedCallback(),(e=this.__childPart)==null||e.setConnected(!0)}disconnectedCallback(){var e;super.disconnectedCallback(),(e=this.__childPart)==null||e.setConnected(!1)}render(){return V}}W._$litElement$=!0;W[It("finalized")]=!0;var We;(We=b.litElementHydrateSupport)==null||We.call(b,{LitElement:W});const ge=b.litElementPolyfillSupportDevMode;ge==null||ge({LitElement:W});(b.litElementVersions??(b.litElementVersions=[])).push("4.2.2");b.litElementVersions.length>1&&queueMicrotask(()=>{Ye("multiple-versions","Multiple versions of Lit loaded. Loading multiple versions is not recommended.")});/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Qe=i=>(e,t)=>{t!==void 0?t.addInitializer(()=>{customElements.define(i,e)}):customElements.define(i,e)};/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */let Xe;globalThis.litIssuedWarnings??(globalThis.litIssuedWarnings=new Set),Xe=(i,e)=>{e+=` See https://lit.dev/msg/${i} for more information.`,!globalThis.litIssuedWarnings.has(e)&&!globalThis.litIssuedWarnings.has(i)&&(console.warn(e),globalThis.litIssuedWarnings.add(e))};const Vt=(i,e,t)=>{const s=e.hasOwnProperty(t);return e.constructor.createProperty(t,i),s?Object.getOwnPropertyDescriptor(e,t):void 0},Ht={attribute:!0,type:String,converter:se,reflect:!1,hasChanged:xe},Wt=(i=Ht,e,t)=>{const{kind:s,metadata:r}=t;r==null&&Xe("missing-class-metadata",`The class ${e} is missing decorator metadata. This could mean that you're using a compiler that supports decorators but doesn't support decorator metadata, such as TypeScript 5.1. Please update your compiler.`);let n=globalThis.litPropertyMetadata.get(r);if(n===void 0&&globalThis.litPropertyMetadata.set(r,n=new Map),s==="setter"&&(i=Object.create(i),i.wrapped=!0),n.set(t.name,i),s==="accessor"){const{name:a}=t;return{set(l){const o=e.get.call(this);e.set.call(this,l),this.requestUpdate(a,o,i,!0,l)},init(l){return l!==void 0&&this._$changeProperty(a,void 0,i,l),l}}}else if(s==="setter"){const{name:a}=t;return function(l){const o=this[a];e.call(this,l),this.requestUpdate(a,o,i,!0,l)}}throw new Error(`Unsupported decorator location: ${s}`)};function X(i){return(e,t)=>typeof t=="object"?Wt(i,e,t):Vt(i,e,t)}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */function T(i){return X({...i,state:!0,attribute:!1})}/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */const Ft=(i,e,t)=>(t.configurable=!0,t.enumerable=!0,Reflect.decorate&&typeof e!="object"&&Object.defineProperty(i,e,t),t);/**
 * @license
 * Copyright 2017 Google LLC
 * SPDX-License-Identifier: BSD-3-Clause
 */globalThis.litIssuedWarnings??(globalThis.litIssuedWarnings=new Set);function jt(i,e){return((t,s,r)=>{const n=a=>{var o;return((o=a.renderRoot)==null?void 0:o.querySelector(i))??null};return Ft(t,s,{get(){return n(this)}})})}const ae="custom:lunar-tracker-card",Ze=37.42182,Ke=-122.08444,oe=360,j=200,B=800,L={summary:!0,altitude:!0,azimuth:!0,illumination:!0,clear_area:!0,reframe:!0};function et(i){return typeof i=="number"&&Number.isFinite(i)}function Bt(i){if(i==="auto")return"auto";if(typeof i=="number"&&Number.isFinite(i))return Math.round(Math.max(j,Math.min(B,i)));if(typeof i=="string"&&i.trim()!==""){const e=Number(i);if(Number.isFinite(e))return Math.round(Math.max(j,Math.min(B,e)))}return oe}function M(i){return et(i)&&i>=-90&&i<=90}function N(i){return et(i)&&i>=-180&&i<=180}function qt(i){return i==="grid"||i==="stacked"||i==="inline"?i:"inline"}function I(i){const e=i??{},t=e.status_items??{},s={summary:typeof t.summary=="boolean"?t.summary:L.summary,altitude:typeof t.altitude=="boolean"?t.altitude:L.altitude,azimuth:typeof t.azimuth=="boolean"?t.azimuth:L.azimuth,illumination:typeof t.illumination=="boolean"?t.illumination:L.illumination,clear_area:typeof t.clear_area=="boolean"?t.clear_area:L.clear_area,reframe:typeof t.reframe=="boolean"?t.reframe:L.reframe},r={type:typeof e.type=="string"&&e.type.trim()?e.type:ae,header:typeof e.header=="string"?e.header:"Lunar Tracker",map_height:Bt(e.map_height),show_status:typeof e.show_status=="boolean"?e.show_status:!0,status_layout:qt(e.status_layout),status_items:s};return M(e.latitude)&&N(e.longitude)&&(r.latitude=e.latitude,r.longitude=e.longitude),e.grid_options&&typeof e.grid_options=="object"&&(r.grid_options={...e.grid_options}),r}function tt(i){return i.summary||i.altitude||i.azimuth||i.illumination||i.clear_area||i.reframe}function it(i,e){var r,n;if(M(i.latitude)&&N(i.longitude))return{latitude:i.latitude,longitude:i.longitude,source:"override"};const t=(r=e==null?void 0:e.config)==null?void 0:r.latitude,s=(n=e==null?void 0:e.config)==null?void 0:n.longitude;return M(t)&&N(s)?{latitude:t,longitude:s,source:"hass"}:{latitude:Ze,longitude:Ke,source:"fallback"}}function st(i){const e=i.map_height==="auto"?320:i.map_height,t=i.header.trim().length>0?52:0;let s=0;return i.show_status&&tt(i.status_items)&&(i.status_layout==="stacked"?s=112:i.status_layout==="grid"?s=86:s=64),t+e+s}function Gt(i){var n;const e=st(i),t=Math.max(4,Math.min(14,Math.round((e+8)/64))),s=(n=i.grid_options)==null?void 0:n.rows;return{columns:12,min_columns:4,rows:typeof s=="number"&&Number.isFinite(s)?Math.max(4,Math.min(16,Math.round(s))):t,min_rows:4,max_rows:16}}function Jt(i){return Math.max(4,Math.ceil(st(i)/50))}function Yt(i){var t,s;const e=(s=(t=i==null?void 0:i.config)==null?void 0:t.location_name)==null?void 0:s.trim();return{type:ae,header:e?`Moon Over ${e}`:"Lunar Tracker",map_height:oe,show_status:!0,status_layout:"inline",status_items:{...L}}}function si(i){const e=I(i),t=[`type: ${e.type}`];if(e.header.length>0){const s=e.header.replace(/"/g,'\\"');t.push(`header: "${s}"`)}else t.push('header: ""');if(e.map_height==="auto"?t.push("map_height: auto"):t.push(`map_height: ${e.map_height}`),M(e.latitude)&&N(e.longitude)&&(t.push(`latitude: ${e.latitude}`),t.push(`longitude: ${e.longitude}`)),t.push(`show_status: ${e.show_status}`),e.show_status&&(t.push(`status_layout: ${e.status_layout}`),t.push("status_items:"),t.push(`  summary: ${e.status_items.summary}`),t.push(`  altitude: ${e.status_items.altitude}`),t.push(`  azimuth: ${e.status_items.azimuth}`),t.push(`  illumination: ${e.status_items.illumination}`),t.push(`  clear_area: ${e.status_items.clear_area}`),t.push(`  reframe: ${e.status_items.reframe}`)),e.grid_options){const s=e.grid_options,r=[];s.columns!==void 0&&r.push(`  columns: ${s.columns}`),s.rows!==void 0&&r.push(`  rows: ${s.rows}`),r.length>0&&(t.push("grid_options:"),t.push(...r))}return t.join(`
`)}var Qt=Object.defineProperty,Xt=Object.getOwnPropertyDescriptor,k=(i,e,t,s)=>{for(var r=s>1?void 0:s?Xt(e,t):e,n=i.length-1,a;n>=0;n--)(a=i[n])&&(r=(s?a(e,t,r):a(r))||r);return s&&r&&Qt(e,t,r),r};let K=null;function Zt(){return K||(K=at(()=>import("./lunar-map-_0ZEoITz.js").then(i=>i.l),[],import.meta.url).catch(i=>{throw K=null,i})),K}let v=class extends W{constructor(){super(...arguments),this.date=null,this.deferLoad=!1,this._config=I(),this._engineState="idle",this._loadError="",this.handleStatusChange=i=>{this._status=i},this.handleReframe=()=>{var i;(i=this._lunarMapEl)==null||i.reframe(!0)}}static getConfigElement(){return document.createElement("lunar-tracker-card-editor")}static getStubConfig(i){return Yt(i)}setConfig(i){if(!i)throw new Error("Invalid configuration for lunar-tracker-card");this._config=I(i)}getCardSize(){return Jt(this._config)}getGridOptions(){return Gt(this._config)}resetLazyPreview(){this._status=void 0,this._loadError="",this._engineState="idle"}async triggerLoad(){if(!(this._engineState==="loading"||this._engineState==="loaded")){this._engineState="loading",this._loadError="";try{await Zt(),this._engineState="loaded"}catch(i){this._loadError=i instanceof Error?i.message:"Unable to load the 3D lunar renderer chunk.",this._engineState="error"}}}connectedCallback(){super.connectedCallback(),!this.deferLoad&&this._engineState==="idle"&&this.triggerLoad()}updated(i){i.has("deferLoad")&&!this.deferLoad&&this._engineState==="idle"&&this.triggerLoad()}renderStatusMetrics(){const i=this._config.status_items,e=this._status,t=[];if(i.altitude&&t.push({label:"Altitude",value:e?`${e.altitudeDeg.toFixed(1)}°`:"—"}),i.azimuth&&t.push({label:"Azimuth",value:e?`${e.azimuthDeg.toFixed(1)}°`:"—"}),i.illumination&&t.push({label:"Illumination",value:e?`${e.illuminationPct}%`:"—"}),i.clear_area){let s="—";e&&(e.isBelowHorizon?s="Below horizon":e.isObstructed?e.unobstructedCellCount>0?s="Clear zone nearby":s="No clear zone":s="Clear at spot"),t.push({label:"Sightline",value:s})}return t.length===0?p``:this._config.status_layout==="grid"?p`
        <div class="metrics-grid">
          ${t.map(s=>p`
              <div class="metric-grid-cell">
                <span class="metric-label">${s.label}</span>
                <span class="metric-value">${s.value}</span>
              </div>
            `)}
        </div>
      `:this._config.status_layout==="stacked"?p`
        <div class="metrics-stacked">
          ${t.map(s=>p`
              <div class="metric-stacked-row">
                <span class="metric-label">${s.label}</span>
                <span class="metric-value">${s.value}</span>
              </div>
            `)}
        </div>
      `:p`
      <div class="metrics-inline">
        ${t.map(s=>p`
            <span class="metric-inline-item">
              <span class="metric-label">${s.label}</span>
              <span class="metric-value">${s.value}</span>
            </span>
          `)}
      </div>
    `}render(){var n;const i=it(this._config,this.hass),e=this._config.header.trim().length>0,t=this._config.show_status&&tt(this._config.status_items),s=this._config.map_height==="auto"?"320px":`${this._config.map_height}px`,r=this._status?this._status.isBelowHorizon?"below":this._status.isObstructed?"obstructed":"clear":"below";return p`
      <ha-card>
        ${e?p`<div class="card-header">${this._config.header}</div>`:""}

        <div class="map-stage" style="--lunar-map-basis: ${s};">
          ${this._engineState==="loaded"?p`
                <lunar-map
                  .latitude=${i.latitude}
                  .longitude=${i.longitude}
                  .date=${this.date}
                  .controlsSafeLeftPx=${0}
                  .controlsSafeTopPx=${0}
                  .onStatusChange=${this.handleStatusChange}
                ></lunar-map>
              `:this._engineState==="error"?p`
                  <div class="loader-overlay">
                    <div class="loader-title">Could not load 3D lunar map</div>
                    <div class="loader-sub">${this._loadError}</div>
                    <button type="button" class="action-btn" @click=${()=>this.triggerLoad()}>
                      Retry
                    </button>
                  </div>
                `:this._engineState==="idle"&&this.deferLoad?p`
                    <div class="loader-overlay">
                      <div class="loader-title">3D Engine Deferred (Lazy Shell Active)</div>
                      <div class="loader-sub">
                        Only the lightweight Home Assistant card shell is loaded. Click below to
                        fetch and mount the 3D WebGL renderer chunk on demand.
                      </div>
                      <button type="button" class="action-btn" @click=${()=>this.triggerLoad()}>
                        Load 3D Lunar Map
                      </button>
                    </div>
                  `:p`
                    <div class="loader-overlay" role="status" aria-live="polite">
                      <div class="spinner" aria-hidden="true"></div>
                      <div class="loader-title">Loading 3D lunar map…</div>
                      <div class="loader-sub">Fetching 3D buildings, terrain, and lunar optics</div>
                    </div>
                  `}
        </div>

        ${t?p`
              <div class="status-footer">
                ${this._config.status_items.summary||this._config.status_items.reframe?p`
                      <div class="status-top-row">
                        ${this._config.status_items.summary?p`
                              <span class="status-summary ${r}">
                                ${this._status?this._status.statusText:this._engineState==="loaded"?"Computing lunar sightline…":"Waiting for 3D map…"}
                              </span>
                            `:p`<span></span>`}
                        ${this._config.status_items.reframe?p`
                              <button
                                type="button"
                                class="action-btn"
                                ?disabled=${this._engineState!=="loaded"}
                                @click=${this.handleReframe}
                              >
                                ${(n=this._status)!=null&&n.isBelowHorizon?"Frame Spot":"Reframe Moon"}
                              </button>
                            `:""}
                      </div>
                    `:""}
                ${this.renderStatusMetrics()}
              </div>
            `:""}
      </ha-card>
    `}};v.styles=je`
    :host {
      display: block;
      height: 100%;
      width: 100%;
      box-sizing: border-box;
      color: var(--primary-text-color, #f1f5f9);
      font-family: var(--ha-card-font-family, inherit);
    }

    ha-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      box-sizing: border-box;
      overflow: hidden;
      background: var(--ha-card-background, var(--card-background-color, #0f1420));
      border-radius: var(--ha-card-border-radius, 12px);
      border: var(--ha-card-border-width, 1px) solid
        var(--ha-card-border-color, var(--divider-color, #1e293b));
      box-shadow: var(--ha-card-box-shadow, none);
    }

    .card-header {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px 12px 16px;
      font-size: var(--ha-card-header-font-size, 1.05rem);
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--ha-card-header-color, var(--primary-text-color, #f8fafc));
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.14));
      line-height: 1.3;
    }

    /*
     * Flex sizing works seamlessly in BOTH Home Assistant layouts:
     * - Masonry view (unconstrained parent): uses the configured flex-basis height.
     * - Sections view / card-height (fixed parent height: 100%): grows or shrinks cleanly
     *   to fill the exact allocated grid rows between header and footer.
     */
    .map-stage {
      position: relative;
      flex: 1 1 var(--lunar-map-basis, 360px);
      min-height: 180px;
      width: 100%;
      background: #07090e;
      overflow: hidden;
    }

    .map-stage lunar-map {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    .loader-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 20px;
      text-align: center;
      background: radial-gradient(circle at 50% 35%, #131c2e 0%, #07090e 78%);
      color: #cbd5e1;
    }

    .spinner {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2.5px solid rgba(56, 189, 248, 0.22);
      border-top-color: var(--primary-color, #38bdf8);
      animation: lunar-spin 0.85s linear infinite;
    }

    @keyframes lunar-spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation: none;
        border-color: var(--primary-color, #38bdf8);
      }
    }

    .loader-title {
      font-size: 0.9rem;
      font-weight: 500;
      color: #f1f5f9;
    }

    .loader-sub {
      font-size: 0.78rem;
      color: #94a3b8;
      max-width: 260px;
      line-height: 1.45;
    }

    .action-btn {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid color-mix(in srgb, var(--primary-color, #38bdf8) 45%, transparent);
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 14%, transparent);
      color: var(--primary-text-color, #e0f2fe);
      font-size: 0.78rem;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .action-btn:hover {
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 24%, transparent);
      border-color: var(--primary-color, #38bdf8);
    }

    .status-footer {
      flex: 0 0 auto;
      padding: 12px 16px;
      border-top: 1px solid var(--divider-color, rgba(148, 163, 184, 0.14));
      background: var(--ha-card-background, var(--card-background-color, #0f1420));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .status-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .status-summary {
      font-size: 0.86rem;
      line-height: 1.4;
      color: var(--primary-text-color, #e2e8f0);
      font-weight: 500;
    }

    .status-summary.clear {
      color: #10b981;
    }

    .status-summary.obstructed {
      color: #f59e0b;
    }

    .status-summary.below {
      color: var(--secondary-text-color, #94a3b8);
    }

    .metrics-inline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
      font-size: 0.8rem;
      color: var(--secondary-text-color, #94a3b8);
    }

    .metric-inline-item {
      display: inline-flex;
      align-items: baseline;
      gap: 5px;
      white-space: nowrap;
    }

    .metric-label {
      color: var(--secondary-text-color, #94a3b8);
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .metric-value {
      color: var(--primary-text-color, #f1f5f9);
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 0.82rem;
      font-weight: 500;
    }

    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
      gap: 10px 14px;
    }

    .metric-grid-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .metrics-stacked {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .metric-stacked-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.1));
    }

    .metric-stacked-row:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
  `;k([X({attribute:!1})],v.prototype,"hass",2);k([X({attribute:!1})],v.prototype,"date",2);k([X({type:Boolean})],v.prototype,"deferLoad",2);k([T()],v.prototype,"_config",2);k([T()],v.prototype,"_engineState",2);k([T()],v.prototype,"_loadError",2);k([T()],v.prototype,"_status",2);k([jt("lunar-map")],v.prototype,"_lunarMapEl",2);v=k([Qe("lunar-tracker-card")],v);var Kt=Object.defineProperty,ei=Object.getOwnPropertyDescriptor,D=(i,e,t,s)=>{for(var r=s>1?void 0:s?ei(e,t):e,n=i.length-1,a;n>=0;n--)(a=i[n])&&(r=(s?a(e,t,r):a(r))||r);return s&&r&&Kt(e,t,r),r};const ti=[{key:"summary",label:"Visibility summary"},{key:"altitude",label:"Altitude (°)"},{key:"azimuth",label:"Azimuth (°)"},{key:"illumination",label:"Illumination (%)"},{key:"clear_area",label:"Clear area status"},{key:"reframe",label:"Reframe button"}],ii=[{value:"inline",label:"Inline"},{value:"grid",label:"Grid"},{value:"stacked",label:"Stacked"}];let E=class extends W{constructor(){super(...arguments),this._rawConfig={type:ae},this._useCustomLocation=!1,this._latDraft="",this._lngDraft="",this._coordError=""}setConfig(i){this._rawConfig={...i??{},type:(i==null?void 0:i.type)??ae};const e=M(this._rawConfig.latitude)&&N(this._rawConfig.longitude);if(this._useCustomLocation=e,e)this._latDraft=String(this._rawConfig.latitude),this._lngDraft=String(this._rawConfig.longitude);else{const t=it(I(this._rawConfig),this.hass);this._latDraft=t.latitude.toFixed(5),this._lngDraft=t.longitude.toFixed(5)}this._coordError=""}emitConfig(i){this._rawConfig=i,this.dispatchEvent(new CustomEvent("config-changed",{detail:{config:i},bubbles:!0,composed:!0}))}handleHeaderInput(i){const e=i.target.value;this.emitConfig({...this._rawConfig,header:e})}handleMapHeightMode(i){const e=i?"auto":typeof this._rawConfig.map_height=="number"?this._rawConfig.map_height:oe;this.emitConfig({...this._rawConfig,map_height:e})}handleMapHeightValue(i){const e=Number(i);if(!Number.isFinite(e))return;const t=Math.round(Math.max(j,Math.min(B,e)));this.emitConfig({...this._rawConfig,map_height:t})}handleLocationModeToggle(i){var l,o,u,d;if(this._useCustomLocation=i,this._coordError="",!i){const c={...this._rawConfig};delete c.latitude,delete c.longitude,this.emitConfig(c);return}const e=Number(this._latDraft),t=Number(this._lngDraft),s=((o=(l=this.hass)==null?void 0:l.config)==null?void 0:o.latitude)??Ze,r=((d=(u=this.hass)==null?void 0:u.config)==null?void 0:d.longitude)??Ke,n=M(e)?e:s,a=N(t)?t:r;this._latDraft=String(n),this._lngDraft=String(a),this.emitConfig({...this._rawConfig,latitude:n,longitude:a})}handleCoordinateInput(i,e){i==="lat"?this._latDraft=e:this._lngDraft=e;const t=Number(this._latDraft),s=Number(this._lngDraft);if(!M(t)||!N(s)){this._coordError="Latitude must be -90 to 90 and longitude -180 to 180.";return}this._coordError="",this.emitConfig({...this._rawConfig,latitude:t,longitude:s})}handleShowStatusChange(i){const e=i.target.checked;this.emitConfig({...this._rawConfig,show_status:e})}handleStatusLayoutChange(i){this.emitConfig({...this._rawConfig,status_layout:i})}handleStatusItemToggle(i,e){const t=I(this._rawConfig);this.emitConfig({...this._rawConfig,status_items:{...t.status_items,[i]:e}})}render(){var a,l,o,u;const i=I(this._rawConfig),e=i.map_height==="auto",t=e?oe:i.map_height,s=(l=(a=this.hass)==null?void 0:a.config)==null?void 0:l.latitude,r=(u=(o=this.hass)==null?void 0:o.config)==null?void 0:u.longitude,n=M(s)&&N(r)?`${s.toFixed(5)}, ${r.toFixed(5)}`:"Not set in Home Assistant (fallback: Googleplex)";return p`
      <div class="editor">
        <div class="section">
          <h4 class="section-title">Appearance & Sizing</h4>
          <div class="field">
            <label class="field-label" for="lt-header">Card header</label>
            <input
              id="lt-header"
              type="text"
              placeholder="Leave blank to hide header"
              .value=${i.header}
              @input=${this.handleHeaderInput}
            />
          </div>

          <div class="field">
            <span class="field-label">Map height</span>
            <div class="segmented segmented-two">
              <button
                type="button"
                class="seg-btn ${e?"active":""}"
                @click=${()=>this.handleMapHeightMode(!0)}
              >
                Auto (HA Sections)
              </button>
              <button
                type="button"
                class="seg-btn ${e?"":"active"}"
                @click=${()=>this.handleMapHeightMode(!1)}
              >
                Fixed px
              </button>
            </div>
            ${e?"":p`
                  <div class="range-row">
                    <input
                      type="range"
                      min=${j}
                      max=${B}
                      step="10"
                      .value=${String(t)}
                      @input=${d=>this.handleMapHeightValue(d.target.value)}
                    />
                    <input
                      class="mono"
                      type="number"
                      min=${j}
                      max=${B}
                      step="10"
                      .value=${String(t)}
                      @change=${d=>this.handleMapHeightValue(d.target.value)}
                    />
                  </div>
                `}
            <span class="field-hint">
              In Home Assistant Sections view, the map automatically fills the card height set in
              the Layout tab.
            </span>
          </div>
        </div>

        <div class="section">
          <h4 class="section-title">Location</h4>
          <div class="segmented segmented-two">
            <button
              type="button"
              class="seg-btn ${this._useCustomLocation?"":"active"}"
              @click=${()=>this.handleLocationModeToggle(!1)}
            >
              Use HA Home
            </button>
            <button
              type="button"
              class="seg-btn ${this._useCustomLocation?"active":""}"
              @click=${()=>this.handleLocationModeToggle(!0)}
            >
              Custom Lat/Lng
            </button>
          </div>
          ${this._useCustomLocation?p`
                <div class="two-col">
                  <div class="field">
                    <label class="field-label" for="lt-lat">Latitude</label>
                    <input
                      id="lt-lat"
                      class="mono"
                      type="number"
                      step="any"
                      .value=${this._latDraft}
                      @input=${d=>this.handleCoordinateInput("lat",d.target.value)}
                    />
                  </div>
                  <div class="field">
                    <label class="field-label" for="lt-lng">Longitude</label>
                    <input
                      id="lt-lng"
                      class="mono"
                      type="number"
                      step="any"
                      .value=${this._lngDraft}
                      @input=${d=>this.handleCoordinateInput("lng",d.target.value)}
                    />
                  </div>
                </div>
                ${this._coordError?p`<span class="validation-error">${this._coordError}</span>`:""}
              `:p`
                <span class="field-hint">
                  Home Assistant location: <span class="mono">${n}</span>
                </span>
              `}
        </div>

        <div class="section">
          <h4 class="section-title">Status Footer</h4>
          <label class="toggle-row">
            <span class="field-label">Show status footer</span>
            <input
              type="checkbox"
              .checked=${i.show_status}
              @change=${this.handleShowStatusChange}
            />
          </label>

          ${i.show_status?p`
                <div class="field">
                  <span class="field-label">Footer layout</span>
                  <div class="segmented">
                    ${ii.map(d=>p`
                        <button
                          type="button"
                          class="seg-btn ${i.status_layout===d.value?"active":""}"
                          @click=${()=>this.handleStatusLayoutChange(d.value)}
                        >
                          ${d.label}
                        </button>
                      `)}
                  </div>
                </div>

                <div class="field">
                  <span class="field-label">Fields to display</span>
                  <div class="checks-grid">
                    ${ti.map(d=>p`
                        <label class="check-item">
                          <input
                            type="checkbox"
                            .checked=${i.status_items[d.key]}
                            @change=${c=>this.handleStatusItemToggle(d.key,c.target.checked)}
                          />
                          <span>${d.label}</span>
                        </label>
                      `)}
                  </div>
                </div>
              `:""}
        </div>
      </div>
    `}};E.styles=je`
    :host {
      display: block;
      color: var(--primary-text-color, #e2e8f0);
      font-family: var(--ha-card-font-family, inherit);
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-bottom: 16px;
      border-bottom: 1px solid var(--divider-color, rgba(148, 163, 184, 0.18));
    }
    .section:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }
    .section-title {
      margin: 0;
      font-size: 0.78rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--secondary-text-color, #94a3b8);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-label {
      font-size: 0.85rem;
      font-weight: 500;
      color: var(--primary-text-color, #e2e8f0);
    }
    .field-hint {
      font-size: 0.76rem;
      color: var(--secondary-text-color, #94a3b8);
      line-height: 1.4;
    }
    input[type='text'],
    input[type='number'] {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color, rgba(148, 163, 184, 0.25));
      background: var(--secondary-background-color, rgba(15, 23, 42, 0.75));
      color: var(--primary-text-color, #f8fafc);
      font-size: 0.875rem;
      font-family: inherit;
      outline: none;
      transition: border-color 140ms ease;
    }
    input[type='text']:focus,
    input[type='number']:focus {
      border-color: var(--primary-color, #38bdf8);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .range-row {
      display: grid;
      grid-template-columns: 1fr 84px;
      align-items: center;
      gap: 10px;
    }
    input[type='range'] {
      width: 100%;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      cursor: pointer;
      user-select: none;
    }
    .toggle-row input[type='checkbox'] {
      width: 16px;
      height: 16px;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .segmented {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }
    .seg-btn {
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--divider-color, rgba(148, 163, 184, 0.24));
      background: transparent;
      color: var(--secondary-text-color, #cbd5e1);
      font-size: 0.82rem;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .seg-btn:hover {
      border-color: var(--primary-color, #38bdf8);
      color: var(--primary-text-color, #f8fafc);
    }
    .seg-btn.active {
      background: color-mix(in srgb, var(--primary-color, #38bdf8) 18%, transparent);
      border-color: var(--primary-color, #38bdf8);
      color: var(--primary-text-color, #f8fafc);
    }
    .segmented-two {
      grid-template-columns: 1fr 1fr;
    }
    .checks-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 12px;
    }
    .check-item {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.84rem;
      cursor: pointer;
      user-select: none;
    }
    .check-item input[type='checkbox'] {
      width: 15px;
      height: 15px;
      margin: 0;
      accent-color: var(--primary-color, #38bdf8);
      cursor: pointer;
    }
    .mono {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .validation-error {
      font-size: 0.76rem;
      color: #f87171;
    }
  `;D([X({attribute:!1})],E.prototype,"hass",2);D([T()],E.prototype,"_rawConfig",2);D([T()],E.prototype,"_useCustomLocation",2);D([T()],E.prototype,"_latDraft",2);D([T()],E.prototype,"_lngDraft",2);D([T()],E.prototype,"_coordError",2);E=D([Qe("lunar-tracker-card-editor")],E);typeof window<"u"&&(window.customCards=window.customCards??[],window.customCards.some(e=>e.type==="lunar-tracker-card")||window.customCards.push({type:"lunar-tracker-card",name:"Lunar Tracker Card",description:"3D lunar sightline, phase, and building-obstruction map lazily loaded on render.",preview:!0}));export{ae as C,Ze as D,W as L,B as M,at as _,Qe as a,Ke as b,je as c,oe as d,L as e,v as f,E as g,p as h,j as i,Bt as j,Gt as k,Jt as l,st as m,si as n,Yt as o,X as p,jt as q,tt as r,M as s,N as t,lt as u,Zt as v,I as w,qt as x,it as y};
