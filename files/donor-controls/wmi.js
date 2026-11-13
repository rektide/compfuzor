// Log the existing provider's calls; never invoke a WMI/firmware method ourselves.
const installed=new Set();
let events=0;
function emit(kind,fields) {
  if(events<10000) send({kind,at:new Date().toISOString(),pid:Process.id,tid:Process.getCurrentThreadId(),...fields});
  else if(events===10000) send({kind:'event-limit',at:new Date().toISOString(),pid:Process.id,limit:10000});
  events++;
}
function hex(p,n) {
  try {return p.isNull()||n<=0?null:Array.from(new Uint8Array(p.readByteArray(Math.min(n,256))),b=>b.toString(16).padStart(2,'0')).join('');}
  catch (_) {return null;}
}
Process.attachModuleObserver({onAdded(m) {
  if(!/^(advapi32|wmiclnt)\.dll$/i.test(m.name)) return;
  for(const api of ['WmiExecuteMethodW','WmiExecuteMethodA']) {
    const address=m.findExportByName(api);
    if(address===null || installed.has(address.toString())) continue;
    Interceptor.attach(address,{
      onEnter(args) {
        let instance=null;
        try {instance=api.endsWith('W')?args[1].readUtf16String():args[1].readUtf8String();} catch (_) {}
        if(!instance || !/^ACPI\\PNP0C14\\/i.test(instance)) return;
        this.match=true; this.instance=instance; this.method=args[2].toUInt32();
        this.size=args[5]; this.output=args[6]; this.capacity=0;
        try {this.capacity=this.size.readU32();} catch (_) {}
        const n=args[3].toUInt32();
        emit('wmi-method-enter',{api,instance,handle:args[0].toString(),method:this.method,input_length:n,input_hex:hex(args[4],n),truncated:n>256,output_capacity:this.capacity});
      },
      onLeave(result) {
        if(!this.match) return;
        let n=0; try {n=this.size.readU32();} catch (_) {}
        emit('wmi-method-leave',{api,instance:this.instance,method:this.method,status:result.toUInt32(),returned:n,output_hex:result.toUInt32()===0?hex(this.output,Math.min(n,this.capacity)):null,truncated:Math.min(n,this.capacity)>256});
      }
    });
    installed.add(address.toString());
    emit('hook',{module:m.name,api,address:address.toString()});
  }
}});
emit('ready',{hook_count:installed.size,coverage:'WmiExecuteMethod A/W for ACPI\\PNP0C14 instances in selected PIDs only; nested forwarded API observations may duplicate; no firmware invocation by observer.'});
