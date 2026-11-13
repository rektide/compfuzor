// Offline analysis only. Bound to donor's staged PenS2Helper driver.
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.DecompInterface;
import ghidra.program.model.listing.*;
import java.io.*;

public class PenSeeds extends GhidraScript {
    public void run() throws Exception {
        if (!"cafcf2dfe8a64e9534c14377e93e6dd37d99154926bc494585e8cf8fa98694b1".equals(currentProgram.getExecutableSHA256()))
            throw new IllegalArgumentException("Wrong driver digest");
        File out = new File(getScriptArgs()[0]);
        if (out.exists() || !out.mkdirs()) throw new IOException("Require new output directory");
        DecompInterface decomp = new DecompInterface();
        try (PrintWriter index = new PrintWriter(new File(out,"index.txt"))) {
            index.println("SHA256 " + currentProgram.getExecutableSHA256());
            index.println("IMAGEBASE " + currentProgram.getImageBase());
            index.println("GHIDRA " + ghidra.framework.Application.getApplicationVersion());
            if (!decomp.openProgram(currentProgram)) throw new IOException(decomp.getLastMessage());
            FunctionIterator functions = currentProgram.getFunctionManager().getFunctions(true);
            while (functions.hasNext()) {
                monitor.checkCancelled();
                Function f = functions.next();
                if (f.isExternal()) continue;
                index.println("FUNCTION " + f.getEntryPoint() + " " + f.getName());
                var result = decomp.decompileFunction(f, 60, monitor);
                try (PrintWriter code = new PrintWriter(new File(out,f.getEntryPoint()+".c"));
                     PrintWriter asm = new PrintWriter(new File(out,f.getEntryPoint()+".asm"))) {
                    code.println("// " + f.getName());
                    code.println(result.decompileCompleted()?result.getDecompiledFunction().getC():result.getErrorMessage());
                    InstructionIterator ins = currentProgram.getListing().getInstructions(f.getBody(),true);
                    while (ins.hasNext()) { Instruction i=ins.next(); asm.println(i.getAddress()+" "+i); }
                }
            }
        } finally { decomp.dispose(); }
    }
}
