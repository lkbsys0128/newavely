import { useLanguage } from "@/components/language-provider";
import { worshipCueRoles } from "@/lib/worship-cue";

export function CueAssigneeOptions({ people, myNames = [] }: { people: string[]; myNames?: string[] }) {
  const { t } = useLanguage();
  const me = people.find(person => myNames.includes(person));
  const others = people.filter(person => !myNames.includes(person));
  return <>
    {me && <option value="mine">{t("cueMine")} · {me}</option>}
    {others.length > 0 && <optgroup label={t("cueFocusPeople")}>
      {others.map(person => <option key={person} value={"person:" + person}>{person}</option>)}
    </optgroup>}
    <optgroup label={t("cueFocusRoles")}>
      {Object.entries(worshipCueRoles).map(([key, role]) =>
        <option key={key} value={"role:" + key}>{t(role.label)}</option>)}
    </optgroup>
  </>;
}
