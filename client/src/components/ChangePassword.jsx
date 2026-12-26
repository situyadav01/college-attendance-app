import { useState } from "react";
import Modal from "./Modal";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../utils/constants";

export default function ChangePassword({ onClose }) {
  const { changePassword } = useAuth();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [msg, setMsg] = useState({ type: "", text: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return setMsg({ type: "error", text: "New passwords do not match" });
    try {
      const data = await changePassword(f.currentPassword, f.newPassword);
      setMsg({ type: "msg", text: data.message || "Password changed" });
      setF({ currentPassword: "", newPassword: "", confirm: "" });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    }
  };

  return (
    <Modal title="Change password" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <input type="password" placeholder="Current password" required value={f.currentPassword} onChange={set("currentPassword")} />
        <input type="password" placeholder="New password (min 6)" required minLength={6} value={f.newPassword} onChange={set("newPassword")} />
        <input type="password" placeholder="Confirm new password" required value={f.confirm} onChange={set("confirm")} />
        {msg.text && <p className={msg.type}>{msg.text}</p>}
        <button>Update password</button>
      </form>
    </Modal>
  );
}
