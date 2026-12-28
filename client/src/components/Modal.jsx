import { Modal as RadixModal } from "./ui/Overlay";

export default function Modal({ title, onClose, children }) {
  return (
    <RadixModal open onOpenChange={(next) => !next && onClose()} title={title}>
      {children}
    </RadixModal>
  );
}
