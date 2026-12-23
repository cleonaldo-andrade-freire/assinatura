"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatMoneyDisplay, formatMoneyInput, parseMoneyInput } from "@/lib/money";
import { defaultClinicAmount } from "@/lib/partnerShare";
import type { Partner } from "@/lib/database.types";
import styles from "@/styles/shell.module.css";

export interface PartnerValue {
  partnerId: string;
  /** Valor da clínica no formato do campo de dinheiro ("750,00"). */
  clinicAmount: string;
}

/** Parceiros da clínica (ativos e desativados — quem usa filtra). */
export function usePartners(clinicId: string, enabled = true): Partner[] {
  const [partners, setPartners] = useState<Partner[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch(`/api/clinics/${clinicId}/partners`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setPartners((d?.partners as Partner[]) ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clinicId, enabled]);
  return partners;
}

/** Corpo do PATCH/POST do tratamento a partir do campo. */
export function partnerPayload(v: PartnerValue): { partner_id: string | null; clinic_amount: number | null } {
  if (!v.partnerId) return { partner_id: null, clinic_amount: null };
  return { partner_id: v.partnerId, clinic_amount: v.clinicAmount ? parseMoneyInput(v.clinicAmount) : 0 };
}

/**
 * Parceria no tratamento: escolhe o parceiro e o valor que fica com a
 * clínica (pré-preenchido pelo percentual padrão, editável pro valor
 * negociado). O paciente continua pagando o valor integral.
 */
export function PartnerFields({
  clinicId,
  price,
  value,
  onChange,
}: {
  clinicId: string;
  /** Preço integral do tratamento, em reais. */
  price: number;
  value: PartnerValue;
  onChange: (v: PartnerValue) => void;
}) {
  const all = usePartners(clinicId);
  // Parceiro já gravado mas desativado depois continua aparecendo na lista.
  const partners = all.filter((p) => p.active || p.id === value.partnerId);
  const clinicAmount = value.clinicAmount ? parseMoneyInput(value.clinicAmount) : 0;
  const partnerAmount = Math.max(0, price - clinicAmount);
  const over = value.partnerId && clinicAmount > price;

  if (partners.length === 0 && !value.partnerId) {
    return (
      <p className={styles.hint} style={{ margin: 0 }}>
        Tratamento feito em parceria com outro dentista?{" "}
        <Link href="/dashboard/configuracoes/parceiros" target="_blank">
          Cadastre os parceiros
        </Link>{" "}
        pra separar a parte da clínica.
      </p>
    );
  }

  return (
    <div className={styles.formRow} style={{ gridTemplateColumns: "1fr 160px", alignItems: "flex-start" }}>
      <div className={styles.field}>
        <label className={styles.label}>Parceria (opcional)</label>
        <select
          className={styles.select}
          value={value.partnerId}
          onChange={(e) => {
            const id = e.target.value;
            const p = partners.find((x) => x.id === id);
            onChange({
              partnerId: id,
              clinicAmount: p ? formatMoneyDisplay(defaultClinicAmount(price, Number(p.default_clinic_pct))) : "",
            });
          }}
        >
          <option value="">Sem parceiro — 100% da clínica</option>
          {partners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.specialty ? ` · ${p.specialty}` : ""}
            </option>
          ))}
        </select>
        {value.partnerId && (
          <span className={styles.hint} style={{ marginTop: 4, color: over ? "var(--danger)" : undefined }}>
            {over
              ? "O valor da clínica não pode passar do valor do tratamento."
              : `Paciente paga R$ ${formatMoneyDisplay(price)} · parceiro R$ ${formatMoneyDisplay(partnerAmount)} · receita da clínica R$ ${formatMoneyDisplay(clinicAmount)}`}
          </span>
        )}
      </div>
      {value.partnerId && (
        <div className={styles.field}>
          <label className={styles.label}>Valor da clínica</label>
          <input
            type="text"
            inputMode="numeric"
            className={styles.input}
            value={value.clinicAmount}
            onChange={(e) => onChange({ ...value, clinicAmount: formatMoneyInput(e.target.value) })}
          />
        </div>
      )}
    </div>
  );
}
