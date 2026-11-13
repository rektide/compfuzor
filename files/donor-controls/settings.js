// Observe only. No NativeFunction calls, replacements, buffer writes or result changes.
// Injection changes process code/timing; this is not zero-impact instrumentation.
const installed = new Set();
const handles = new Map();
let events = 0;
function emit(kind, fields) {
  if (events < 10000) send({kind,at:new Date().toISOString(),pid:Process.id,tid:Process.getCurrentThreadId(),...fields});
  else if (events === 10000) send({kind:'event-limit',at:new Date().toISOString(),pid:Process.id,limit:10000});
  events++;
}
function text(p) { try {return p.isNull()?null:p.readUtf16String().slice(0,512);} catch (_) {return null;} }
function hex(p,n) {
  try {return p.isNull()||n<=0?null:Array.from(new Uint8Array(p.readByteArray(Math.min(n,128))),b=>b.toString(16).padStart(2,'0')).join('');}
  catch (_) {return null;}
}
function stack(context) {
  return Thread.backtrace(context,Backtracer.ACCURATE).slice(0,10).map(p=>{
    const m=Process.findModuleByAddress(p);
    return m?m.name+'+'+p.sub(m.base).toString():p.toString();
  });
}
function hook(m,name,callbacks) {
  const address=m.findExportByName(name);
  if(address===null || installed.has(address.toString())) return;
  Interceptor.attach(address,callbacks);
  installed.add(address.toString());
  emit('hook',{module:m.name,name,address:address.toString()});
}
Process.attachModuleObserver({onAdded(m) {
  if(/^ntdll\.dll$/i.test(m.name)) {
    hook(m,'NtDeviceIoControlFile',{
      onEnter(args) {
        this.code=args[5].toUInt32();
        // AFD/socket IOCTLs were background IPC, not the observed device control.
        this.selected=(this.code>>>16)!==0x12;
        if(!this.selected) return;
        this.h=args[0].toString(); this.iosb=args[4]; this.out=args[8]; this.capacity=args[9].toUInt32();
        const n=args[7].toUInt32();
        emit('nt-ioctl-enter',{handle:this.h,path:handles.get(this.h)||null,code:'0x'+this.code.toString(16),input_length:n,input_hex:hex(args[6],n),truncated:n>128,output_capacity:this.capacity,stack:stack(this.context)});
      },
      onLeave(result) {
        if(!this.selected) return;
        const status=result.toUInt32(); let n=0;
        try {if(status===0) n=Process.pointerSize===8?this.iosb.add(8).readU64().toNumber():this.iosb.add(4).readU32();} catch (_) {}
        emit('nt-ioctl-leave',{handle:this.h,code:'0x'+this.code.toString(16),status,returned:n,output_hex:status===0?hex(this.out,Math.min(n,this.capacity)):null,truncated:Math.min(n,this.capacity)>128});
      }
    });
    hook(m,'NtSetValueKey',{
      onEnter(args) {
        let name=null;
        try {name=args[1].add(Process.pointerSize===8?8:4).readPointer().readUtf16String(args[1].readU16()/2);} catch (_) {}
        if(/pressure|battery|extender|charge|pen/i.test(name||'')) {
          this.name=name; const n=args[5].toUInt32();
          emit('registry-write-enter',{name,key:args[0].toString(),type:args[3].toUInt32(),length:n,hex:hex(args[4],n),truncated:n>128,stack:stack(this.context)});
        }
      },
      onLeave(result) {if(this.name) emit('registry-write-leave',{name:this.name,status:result.toUInt32()});}
    });
  }
  if(/^kernelbase\.dll$/i.test(m.name)) hook(m,'CreateFileW',{
    onEnter(args) {this.path=text(args[0]);},
    onLeave(result) {
      if(/sabi|safi|wcom|pen|hid#/i.test(this.path||'') && result.toInt32()!==-1) {
        handles.set(result.toString(),this.path);
        emit('device-open',{path:this.path,handle:result.toString()});
      }
    }
  });
  if(/^hid\.dll$/i.test(m.name)) for(const api of ['HidD_SetFeature','HidD_GetFeature']) hook(m,api,{
    onEnter(args) {
      this.h=args[0].toString(); this.p=args[1]; this.n=args[2].toUInt32();
      emit('hid-enter',{api,handle:this.h,path:handles.get(this.h)||null,length:this.n,hex:hex(this.p,this.n),truncated:this.n>128,stack:stack(this.context)});
    },
    onLeave(result) {emit('hid-leave',{api,handle:this.h,result:result.toInt32(),last_error:this.lastError,hex:hex(this.p,this.n),truncated:this.n>128});}
  });
}});
emit('ready',{arch:Process.arch,hook_count:installed.size,coverage:'Selected PIDs only; network IOCTLs excluded; no ReadFile hooks; no kernel or async completion tracing; existing/reused handle paths may be unknown or stale.'});
