// Static queries for donor's exact RTKVHD64.sys; never executes that driver.
// @category AudioResearch
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.DecompInterface;
import ghidra.program.model.listing.*;
import ghidra.program.model.address.*;
import ghidra.program.model.scalar.Scalar;
import ghidra.program.model.symbol.Reference;
import java.io.*;
import java.util.*;

public class AudioSeeds extends GhidraScript {
    public void run() throws Exception {
        String[] args = getScriptArgs();
        if (args.length == 0) throw new IllegalArgumentException("Supply a fresh output directory");
        String sha = currentProgram.getExecutableSHA256();
        if (!"03c6f7d21684d1026c0b106eddb798902cbda207ae0ccb4b350b5831592ef81a".equals(sha)) {
            throw new IllegalArgumentException("This query profile is specific to donor driver SHA-256; got " + sha);
        }
        File outdir = new File(args[0]);
        if (outdir.exists()) throw new IllegalArgumentException("Output directory must be new: " + outdir);
        if (!outdir.mkdirs()) throw new IOException("Cannot create " + outdir);
        Set<Function> selected = new LinkedHashSet<>();
        try (PrintWriter out = new PrintWriter(new File(outdir, "seeds.txt"))) {
            out.println("PROGRAM " + currentProgram.getName() + " SHA256 " + sha);
            out.println("GHIDRA " + ghidra.framework.Application.getApplicationVersion());
            out.println("IMAGEBASE " + currentProgram.getImageBase());
            if (args.length > 1 && args[1].startsWith("fields")) {
                Set<Long> wanted = new HashSet<>(Arrays.asList(0x264L, 0x265L));
                if (args[1].startsWith("fields:")) {
                    wanted.clear();
                    for (String value : args[1].substring(7).split(",")) wanted.add(Long.parseLong(value, 16));
                }
                Map<Function, Set<Long>> values = new LinkedHashMap<>();
                InstructionIterator insns = currentProgram.getListing().getInstructions(true);
                while (insns.hasNext() && !monitor.isCancelled()) {
                    Instruction ins = insns.next();
                    Function f = getFunctionContaining(ins.getAddress());
                    if (f == null) continue;
                    Set<Long> scalars = values.computeIfAbsent(f, k -> new HashSet<>());
                    for (int i = 0; i < ins.getNumOperands(); i++) {
                        for (Object obj : ins.getOpObjects(i)) {
                            if (!(obj instanceof Scalar)) continue;
                            long v = ((Scalar)obj).getUnsignedValue();
                            scalars.add(v);
                            if (wanted.contains(v) && !ins.toString().contains("RSP")) {
                                out.println("FIELD " + ins.getAddress() + " " + ins + " FUNCTION " + f);
                                selected.add(f);
                            }
                        }
                    }
                }
                Function coef = getFunctionAt(toAddr("002e5628"));
                for (var entry : values.entrySet()) {
                    Set<Long> v = entry.getValue();
                    Function f = entry.getKey();
                    if (args[1].equals("fields") && v.containsAll(Arrays.asList(0x22L, 0x23L, 0x25L, 0x26L)) && f.getCalledFunctions(monitor).contains(coef)) {
                        out.println("COEF_TUNNEL " + f.getEntryPoint() + " " + f.getName());
                        selected.add(f);
                    }
                }
            } else if (args.length > 1) {
                for (int i = 1; i < args.length; i++) {
                    Address address = toAddr(args[i]);
                    Function f = getFunctionContaining(address);
                    if (f == null) f = getFunctionAt(address);
                    if (f != null) selected.add(f);
                    out.println("SELECT " + address + " " + f);
                    for (Reference ref : getReferencesTo(address)) {
                        out.println("XREF " + ref);
                        Function owner = getFunctionContaining(ref.getFromAddress());
                        if (f == null && owner != null) selected.add(owner);
                    }
                }
            } else {
                InstructionIterator insns = currentProgram.getListing().getInstructions(true);
                while (insns.hasNext() && !monitor.isCancelled()) {
                    Instruction ins = insns.next();
                    for (int i = 0; i < ins.getNumOperands(); i++) {
                        for (Object obj : ins.getOpObjects(i)) {
                            if (!(obj instanceof Scalar)) continue;
                            long v = ((Scalar)obj).getUnsignedValue();
                            if (v == 0xc14f || v == 0x144dc14fL || v == 0xc14f144dL || v == 0xc135) {
                                Function f = getFunctionContaining(ins.getAddress());
                                out.println("ID " + ins.getAddress() + " " + ins + " FUNCTION " + f);
                                if (f != null) selected.add(f);
                            }
                        }
                    }
                }
                DataIterator data = currentProgram.getListing().getDefinedData(true);
                while (data.hasNext()) {
                    Data d = data.next();
                    Object value = d.getValue();
                    if (!(value instanceof String)) continue;
                    String s = (String)value;
                    if (!s.toLowerCase(Locale.ROOT).matches(".*(maxim|max983|gverbsubsystem|coefindex|verbtable).*")) continue;
                    out.println("STRING " + d.getAddress() + " " + s);
                    for (Reference ref : getReferencesTo(d.getAddress())) {
                        Function f = getFunctionContaining(ref.getFromAddress());
                        out.println("XREF " + ref + " FUNCTION " + f);
                        if (f != null) selected.add(f);
                    }
                }
            }
            out.println("SELECTED " + selected.size());
            DecompInterface decomp = new DecompInterface();
            try {
                if (!decomp.openProgram(currentProgram)) throw new IOException(decomp.getLastMessage());
                for (Function f : selected) {
                    monitor.checkCancelled();
                    out.println("FUNCTION " + f.getEntryPoint() + " " + f.getName() + " SIZE " + f.getBody().getNumAddresses());
                    for (Function callee : f.getCalledFunctions(monitor)) out.println("CALLEE " + callee.getEntryPoint() + " " + callee.getName());
                    for (Function caller : f.getCallingFunctions(monitor)) out.println("CALLER " + caller.getEntryPoint() + " " + caller.getName());
                    out.flush();
                    var result = decomp.decompileFunction(f, 120, monitor);
                    try (PrintWriter code = new PrintWriter(new File(outdir, f.getEntryPoint() + ".c"))) {
                        code.println("// " + f.getName() + " " + f.getEntryPoint());
                        if (result.decompileCompleted()) code.println(result.getDecompiledFunction().getC());
                        else code.println("// FAILED: " + result.getErrorMessage());
                    }
                    try (PrintWriter asm = new PrintWriter(new File(outdir, f.getEntryPoint() + ".asm"))) {
                        InstructionIterator body = currentProgram.getListing().getInstructions(f.getBody(), true);
                        while (body.hasNext()) {
                            Instruction ins = body.next();
                            asm.println(ins.getAddress() + " " + ins);
                        }
                    }
                }
            } finally {
                decomp.dispose();
            }
        }
    }
}
