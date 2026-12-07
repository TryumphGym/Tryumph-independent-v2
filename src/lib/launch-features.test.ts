import {expect,it} from "vitest";
import {safeExternalUrl,validStoreItem} from "./launch-features";
it.each(["javascript:alert(1)","http://shop.example/item","https://user:pass@shop.example/item","https://localhost./","https://127.0.0.2/","https://0x7f000001/","https://[::1]/","https://printer.local/","https://server.internal/","https://192.168.1.1/"])("rejects a nonpublic or misleading seller destination %s",url=>expect(safeExternalUrl(url)).toBe(false));
it("retains normal HTTPS merchant URLs and does not treat format validation as merchant approval",()=>{
 expect(safeExternalUrl("https://shop.example/item?ref=trainer")).toBe(true);
 expect(validStoreItem("Resistance band","https://shop.example/item",15)).toBeNull();
 expect(validStoreItem("Resistance band","https://shop.example/item",Infinity)).not.toBeNull();
});
