"use client";

import { PREFER_FULL_KEY } from "./prefs";
import s from "./mobileApp.module.css";

export function FullVersionButton() {
  return (
    <button
      type="button"
      className={s.secondary}
      onClick={() => {
        localStorage.setItem(PREFER_FULL_KEY, "1");
        window.location.href = "/dashboard";
      }}
    >
      Abrir versão completa
    </button>
  );
}
