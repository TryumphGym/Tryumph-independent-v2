import { Download } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function GetAppButton({ className = "" }: { className?: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={className}>
          <Download aria-hidden="true" className="h-4 w-4" /> Get the App
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-lg">
        <DialogTitle className="pr-6 font-display">Get the Tryumph app</DialogTitle>
        <DialogDescription>Install Tryumph on your home screen using your browser.</DialogDescription>
        <div>
          <p className="mb-2 text-sm font-semibold">iPhone (Safari)</p>
          <p className="mb-4 text-sm text-muted-foreground">Tap the Share button, then “Add to Home Screen.”</p>
          <p className="mb-2 text-sm font-semibold">Android (Chrome)</p>
          <p className="text-sm text-muted-foreground">Tap the ⋮ menu, then “Install app” or “Add to Home screen.”</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
