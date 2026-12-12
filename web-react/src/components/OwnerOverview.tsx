import { useState } from "react";
import { api } from "../lib/api";
import "./owner.css";

type Overview = {
  profiles: number;
  accounts: number;
  active: number;
  premium: number;
  days: { date: string; new: number; events: number }[];
};

export default function OwnerOverview() {
  const [data, setData] = useState<Overview>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function refresh() {
    if (loading) return;
    setLoading(true);
    setError(false);
    try {
      setData(await api<Overview>("/api/owner/overview"));
    } catch {
      setData(undefined);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  const peak = Math.max(1, ...(data?.days.map(day => day.events) ?? []));
  return (
    <details className="owner-overview v2-panel" onToggle={e => {
      if (e.currentTarget.open && !data) void refresh();
    }}>
      <summary>Панель владельца</summary>
      <div className="owner-tools">
        <span role="status">{error ? "Не удалось получить отчёт" : loading ? "Загрузка…" : "7 дней · UTC"}</span>
        <button type="button" disabled={loading} onClick={refresh}>Обновить</button>
      </div>
      {data && <>
        <dl>
          {([["Все профили", data.profiles], ["Аккаунты с логином", data.accounts],
            ["Активные за неделю", data.active], ["Premium и Platinum", data.premium]] as const)
            .map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count.toLocaleString("ru-RU")}</dd></div>)}
        </dl>
        <table>
          <thead><tr><th>Дата</th><th>Регистрации</th><th>События</th></tr></thead>
          <tbody>{data.days.map(day => (
            <tr key={day.date}>
              <th scope="row"><time dateTime={day.date}>{day.date.slice(5).split("-").reverse().join(".")}</time></th>
              <td>{day.new}</td>
              <td><span aria-hidden="true" style={{width: (100 * day.events / peak) + "%"}} />{day.events}</td>
            </tr>
          ))}</tbody>
        </table>
        <p>Активные — уникальные профили с учебными событиями за неделю, включая сегодня.
          Учитываются только действия, которые приложение передало в журнал обучения.
          В Premium и Platinum входят все действующие подписки, включая бонусные.</p>
      </>}
    </details>
  );
}
