import { useLanguage } from "@/components/language-provider";
import { worshipCueRoles } from "@/lib/worship-cue";

export function CueAssigneeOptions({ people }: { people: string[] }) {
  const { t } = useLanguage();
  return <>
    {people.length > 0 && <optgroup label={t("cueFocusPeople")}>
      {people.map(person => <option key={person} value={"person:" + person}>{person}</option>)}
    </optgroup>}
    <optgroup label={t("cueFocusRoles")}>
      {Object.entries(worshipCueRoles).map(([key, role]) =>
        <option key={key} value={"role:" + key}>{t(role.label)}</option>)}
    </optgroup>
  </>;
}
