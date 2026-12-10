"use client";
import { useRef, useState } from "react";
import { addStaff } from "@/lib/biz/staff-actions";
import { btnGhost, btnPrimary, input, label } from "@/components/ui";
import { useSave } from "@/components/biz/safety/useSave";

/** Supplier manager, at the foot of "Team today": add a yard picker, driver or counter. Opens in place. */
export function AddStaff() {
  const [name, setName] = useState("");
  const [role, setRole] = useState("yard");
  const [phone, setPhone] = useState("");
  const { pending, err, run } = useSave();
  const box = useRef<HTMLDetailsElement>(null);
  const save = () => run(() => addStaff({ name, role, phone }), () => {
    window.dispatchEvent(new CustomEvent("rl-toast", { detail: `✓ ${name.trim()} added to the team` }));
    setName("");
    setPhone("");
    if (box.current) box.current.open = false;
  });
  return (
    <details ref={box} className="mt-3 border-t border-edge pt-3">
      <summary className={`${btnGhost} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>+ Add staff</summary>
      <form className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_10rem_auto]" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="min-w-0">
          <label className={label} htmlFor="staff-name">Name</label>
          <input id="staff-name" className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={60} required />
        </div>
        <div>
          <label className={label} htmlFor="staff-role">What they do</label>
          <select id="staff-role" className={input} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="yard">Yard picker</option>
            <option value="driver">Driver</option>
            <option value="counter">Counter</option>
          </select>
        </div>
        <div>
          <label className={label} htmlFor="staff-phone">Mobile <span className="font-normal text-mute">(optional)</span></label>
          <input id="staff-phone" className={input} type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07…" maxLength={20} />
        </div>
        <button type="submit" className={`${btnPrimary} min-h-10`} disabled={pending}>{pending ? "Adding…" : "Add to team"}</button>
      </form>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      <p className="mt-2 text-xs text-mute">They show here and can be named on orders as the picker or driver. With a mobile, they can sign in with a code texted to it.</p>
    </details>
  );
}
