import { BadgeCheck, ShieldCheck, Headset, BadgeIndianRupee } from "lucide-react";
import { SectionHeader } from "./ui";

const ITEMS = [
  { icon: BadgeCheck, label: "Verified Professionals", tone: "text-green-600" },
  { icon: ShieldCheck, label: "Work Assurance", tone: "text-amber-500" },
  { icon: Headset, label: "On-Time Support", tone: "text-orange-500" },
  { icon: BadgeIndianRupee, label: "Affordable Price", tone: "text-emerald-600" },
];

/** "Happiness Guarantee" strip shown on every service page. */
export default function HappinessGuarantee() {
  return (
    <section aria-labelledby="happiness-guarantee">
      <SectionHeader id="happiness-guarantee" title="Happiness Guarantee" align="center" />
      <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
        {ITEMS.map(({ icon: Icon, label, tone }) => (
          <li
            key={label}
            className="flex flex-col items-center rounded-2xl border border-[var(--line)] bg-white p-4 text-center shadow-[var(--shadow-sm)] transition-shadow hover:shadow-md sm:p-6"
          >
            <span className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-slate-50 sm:h-20 sm:w-20">
              <Icon className={`h-7 w-7 sm:h-10 sm:w-10 ${tone}`} aria-hidden="true" />
            </span>
            <p className="text-[14px] font-semibold text-[var(--ink)] sm:text-[16px]">{label}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
