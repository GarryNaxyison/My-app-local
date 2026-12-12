import { useState } from "react";
import { api } from "../lib/api";
import "./owner.css";

type Day = {
  date: string; new: number; events: number; active: number;
  payments: number; rub_kopecks: number; stars: number;
  ai_calls: number; ai_priced: number; ai_credits: number;
};

type Overview = {
  profiles: number; accounts: number; active: number; premium: number;
  tracking_since: string;
  retention: { d1: number; d1_base: number; d7: number; d7_base: number };
  days: Day[];
};

const series = {
  active: "Участники", new: "Регистрации", events: "События",
  rub_kopecks: "Рубли", stars: "Stars", ai_credits: "Кредиты AI",
};
type Metric = keyof typeof series;
const metrics = Object.keys(series) as Metric[];
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 8 });
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });
const shortDate = (value: string) => value.slice(5, 10).split("-").reverse().join(".");
const format = (key: Metric, value: number) => key === "rub_kopecks" ? money.format(value / 100) : number.format(value);
const percent = new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 });

function Retention({ day, count, base }: { day: number; count: number; base: number }) {
  return <div>
    <dt>На {day}-й день</dt>
    <dd>{base ? percent.format(count / base) : "Нет данных"}</dd>
    <small>{base ? count + " из " + base : "Нет подходящих профилей"}</small>
  </div>;
}

function Report({ data }: { data: Overview }) {
  const [metric, setMetric] = useState<Metric>("active");
  const { days, retention: r, tracking_since: since } = data;
  const sum = (field: Exclude<keyof Day, "date">) => days.reduce((n, day) => n + day[field], 0);
  const priced = sum("ai_priced");
  const known = (d: Day) => {
    if (metric === "ai_credits") return d.ai_priced > 0;
    return (metric !== "rub_kopecks" && metric !== "stars") || d.date >= since.slice(0, 10);
  };
  const peak = Math.max(...days.map(day => day[metric])) || 1;
  const label = (day: Day) => known(day) ? format(metric, day[metric]) : "—";
  const first = shortDate(days[0].date);
  const last = shortDate(days[days.length - 1].date);
  return <>
    <dl className="owner-kpis">
      {([["Профили", data.profiles], ["С логином", data.accounts], ["Активные", data.active],
         ["Premium и Platinum", data.premium]] as const).map(([key, n]) =>
        <div key={key}><dt>{key}</dt><dd>{number.format(n)}</dd></div>)}
    </dl>
    <div className="owner-split">
      <section>
        <h3>Поступления и AI</h3>
        <dl className="owner-finance">
          <div><dt>ЮKassa</dt><dd>{money.format(sum("rub_kopecks") / 100)}</dd></div>
          <div><dt>Telegram Stars</dt><dd>{number.format(sum("stars"))} XTR</dd></div>
          <div><dt>OpenRouter</dt><dd>{priced ? number.format(sum("ai_credits")) + " кр." : "Нет данных"}</dd></div>
        </dl>
        <p>Платежей за период — {sum("payments")}. Суммы до комиссий и возвратов. Цена известна для {priced} из {sum("ai_calls")} ответов AI.</p>
        <small>Учёт с {new Date(since).toLocaleString("ru-RU", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC</small>
      </section>
      <section>
        <h3>Возврат к занятиям</h3>
        <dl className="owner-retention">
          <Retention day={1} count={r.d1} base={r.d1_base} />
          <Retention day={7} count={r.d7} base={r.d7_base} />
        </dl>
        <p>Считаем возврат через 1 и 7 дней после первого учебного события. Учитываем тех, у кого день возврата попал в выбранный период и уже завершился.</p>
      </section>
    </div>
    <div className="owner-tools">
      <h3>Динамика</h3><span>{first} — {last} · UTC</span>
    </div>
    <div className="owner-switch" role="group" aria-label="Показатель графика">
      {metrics.map(key => <button key={key} type="button" aria-pressed={metric === key}
        onClick={() => setMetric(key)}>{series[key]}</button>)}
    </div>
    <div className="owner-plot" role="img" aria-label={series[metric] + " за " + days.length + " дней. Значения в таблице ниже."}>
      {days.map(day => <div key={day.date} title={shortDate(day.date) + " · " + label(day)}>
        <span style={{ height: (100 * day[metric] / peak) + "%" }} data-known={known(day)} />
      </div>)}
    </div>
    <div className="owner-axis"><span>{first}</span>
      <span>Пик · {days.some(known) ? format(metric, Math.max(...days.map(day => day[metric]))) : "—"}</span>
      <span>{last}</span>
    </div>
    <details className="owner-breakdown">
      <summary>По дням</summary>
      <table>
        <thead><tr><th>Дата</th><th>{series[metric]}</th>{metric === "ai_credits" && <th>С ценой</th>}</tr></thead>
        <tbody>{[...days].reverse().map(day => <tr key={day.date}>
          <th scope="row"><time dateTime={day.date}>{shortDate(day.date)}</time></th>
          <td>{label(day)}</td>
          {metric === "ai_credits" && <td>{day.ai_priced} / {day.ai_calls}</td>}
        </tr>)}</tbody>
      </table>
    </details>
    <p>Активные — уникальные профили с учебными событиями за период. Журнал охватывает часть действий в приложении. Регистрации учитывают сохранившиеся аккаунты. Подписки включают бонусные. Прочерк означает отсутствие данных.</p>
  </>;
}

export default function OwnerOverview() {
  const [data, setData] = useState<Overview>();
  const [period, setPeriod] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function refresh(days: number) {
    if (loading) return;
    setLoading(true);
    setError(false);
    setPeriod(days);
    if (days !== period) setData(undefined);
    try {
      const report = await api<Overview>("/api/owner/overview?days=" + days);
      if (!report.retention || report.days.length !== days) throw Error();
      setData(report);
    } catch {
      setData(undefined);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return <details className="owner-overview v2-panel" onToggle={e => {
    if (e.currentTarget.open && !data) void refresh(period);
  }}>
    <summary>Панель владельца</summary>
    <div className="owner-tools">
      <div className="owner-switch" role="group" aria-label="Период">
        {[7, 30].map(n => <button type="button" key={n} aria-pressed={n === period}
          disabled={loading} onClick={() => void refresh(n)}>{n} дней</button>)}
      </div>
      <button type="button" disabled={loading} onClick={() => void refresh(period)}>Обновить</button>
    </div>
    <div role="status">{error ? "Не удалось получить отчёт. Попробуйте обновить." : loading ? "Загрузка…" : ""}</div>
    {data && <Report data={data} />}
  </details>;
}
