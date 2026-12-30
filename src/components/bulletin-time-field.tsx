import { useLanguage } from "./language-provider";
import styles from "./bulletin-editor.module.css";

const twoDigits = (n: number) => String(n).padStart(2, "0");
const minutes = Array.from({ length: 60 }, (_, i) => twoDigits(i));

type Props = {
  label: string;
  value: string;
  onChange: (time: string) => void;
  optional?: boolean;
  disabled?: boolean;
};

// Native time inputs can force a 24-hour clock based on the device settings.
export function BulletinTimeField({ label, value, onChange, optional, disabled }: Props) {
  const { locale } = useLanguage();
  const ko = locale === "ko";
  const [hh, mm] = value.split(":");
  const period = Number(hh) >= 12 ? "PM" : "AM";
  const hour = Number(hh) % 12 || 12;
  function change(nextPeriod: string, nextHour: number, nextMinute: string) {
    const h = nextHour % 12 + (nextPeriod === "PM" ? 12 : 0);
    onChange(twoDigits(h) + ":" + nextMinute);
  }

  const meridiem = <select aria-label={ko ? "오전/오후" : "AM/PM"} value={value ? period : ""}
    onChange={e => e.target.value ? change(e.target.value, hour, mm ?? "00") : onChange("")}>
    {optional && <option value="">{disabled ? "—" : ko ? "미정" : "TBD"}</option>}
    <option value="AM">{ko ? "오전" : "AM"}</option>
    <option value="PM">{ko ? "오후" : "PM"}</option>
  </select>;

  return <fieldset className={styles.clock} disabled={disabled} lang={locale}>
    <legend>{label}</legend>
    <div>
      {ko && meridiem}
      <select aria-label={ko ? "시" : "Hour"} value={value ? hour : ""}
        onChange={e => change(period, Number(e.target.value), mm ?? "00")}>
        {optional && <option value="" disabled>—</option>}
        {Array.from({ length: 12 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h}{ko && "시"}</option>)}
      </select>
      <select aria-label={ko ? "분" : "Minute"} value={mm ?? ""} onChange={e => change(period, hour, e.target.value)}>
        {optional && <option value="" disabled>—</option>}
        {minutes.map(m => <option key={m} value={m}>{m}{ko && "분"}</option>)}
      </select>
      {!ko && meridiem}
    </div>
  </fieldset>;
}
