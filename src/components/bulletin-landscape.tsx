import styles from "./community-home.module.css";

/** Decorative print on the weekly bulletin cover. */
export function BulletinLandscape() {
  return (
    <svg className={styles.landscape} viewBox="0 0 252 154" aria-hidden="true" focusable="false" fill="currentColor">
      <circle cx="171" cy="61" r="32" fill="var(--sun)" />
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <path d="M101 46q5-1 8 4 2-6 7-7M121 34q4-1 6 3 2-4 6-5M90 58q4-1 6 2 1-4 5-5" />
      </g>
      <path opacity=".17" d="M0 151Q54 130 80 105L110 85l9 4 22-15 19 10 29-13 12 3 34-23 17 9v94H0Z" />
      <path opacity=".27" d="M32 154Q76 104 136 106T252 77v77Z" />
      <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path fill="var(--wall)" d="M134 117V95l19-17 19 17v22Z" />
        <path d="M153 78h31l19 17h-31Z" />
        <path fill="var(--wall)" d="M172 95h30v22h-30Z" />
        <path fill="var(--wall)" d="M146 83V66h14v17l-7-6Z" />
        <path d="M144 66l9-21 9 21ZM153 46V33m-5 5h10" />
        <path fill="none" strokeWidth="4" strokeLinecap="round" d="M132 96l21-19 21 19" />
      </g>
      <path d="M151 76v-5a2 2 0 0 1 4 0v5Zm-4 41v-12a6 6 0 0 1 12 0v12Zm31-8v-7a2 2 0 0 1 4 0v7Zm8 0v-7a2 2 0 0 1 4 0v7Zm8 0v-7a2 2 0 0 1 4 0v7Z" />
      <circle cx="153" cy="90" r="3" />
      <path d="M0 154q65-15 112-34t140-4v38Z" />
      <path fill="var(--hill)" d="M59 154q71-3 121-27t72-25v52Z" />
      <g fill="var(--hill)">
        <path d="m216 51-10 25h5l-10 17h7l-12 21h40l-12-21h7l-10-17h5Zm24-23-12 32h6l-15 25h9l-17 27h41V60Z" />
      </g>
      <path d="m116 76-7 17h4l-8 14h4l-9 16h31l-9-16h5l-8-14h4Zm-21 15-6 14h3l-8 13h4l-8 14h27l-7-14h4l-7-13h3Z" />
    </svg>
  );
}
