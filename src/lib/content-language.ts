// Authored Korean content remains Korean when the surrounding UI is translated.
// Do not guess a language for Latin text, names, numbers or other scripts.
export function authoredLanguage(text: string | undefined): "ko" | undefined {
  return text && /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u.test(text) ? "ko" : undefined;
}
