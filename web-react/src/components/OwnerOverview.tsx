import { useState } from "react";
import { api } from "../lib/api";
import "./owner.css";

type Day = {
  date: string; new: number; events: number; active: number;
  payments: number; rub_kopecks: number; stars: number;
  ai_calls: number; ai_priced: number; ai_credits: number;
};

type TransferGroup = {
  variant: "control" | "offer";
  shown?: number; clicked?: number; after_click?: number;
  learners: number; purchasers: number; day_seven_returns: number;
  free_started: number; free_completed: number;
  voice_calls: number; voice_priced: number; voice_credits: number;
};

type TravelCounts = {
  travel_started: number; travel_completed: number; travel_review: number; travel_scene: number;
};

type Routes = TravelCounts & {
  android?: TravelCounts & { scenes?: Record<string, number>; lesson_started?: number; lesson_completed?: number };
  lesson_started: number; lesson_completed: number; scenes: Record<string, number>;
};

type Overview = {
  routes?: Routes;
  premium_transfer?: TransferGroup[];
  premium_transfer_enabled?: boolean;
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

function TransferReport({ groups, enabled }: { groups: TransferGroup[]; enabled: boolean }) {
  if (!groups.length) return <p>Premium после упражнения · {enabled
    ? "Идёт набор участников. Первые результаты появятся через 8 суток после включения первого участника."
    : "Эксперимент выключен. Завершённых наблюдений пока нет."}</p>;
  const rate = (count: number, total: number) => total
    ? percent.format(count / total) + " · " + count + " из " + total : "Нет данных";
  return <section aria-label="Эксперимент Premium">
    <div className="owner-tools"><h3>Premium после упражнения</h3><span>За всё время · {enabled ? "Идёт набор" : "Набор остановлен"}</span></div>
    <p>Сравниваем участников через 8 суток после распределения. Покупки, уроки и расходы учитываем за первые 7 суток. Период графика на это сравнение не влияет.</p>
    <div className="owner-split">
      {(["control", "offer"] as const).map(variant => {
        const group = groups.find(item => item.variant === variant);
        return <section key={variant}>
          <h3>{variant === "control" ? "Без предложения" : "С предложением"}</h3>
          {group?.learners ? <dl className="owner-finance">
            <div><dt>Участники</dt><dd>{number.format(group.learners)}</dd></div>
            <div><dt>Купили подписку</dt><dd>{rate(group.purchasers, group.learners)}</dd></div>
            {variant === "offer" && group.shown != null && group.clicked != null && group.after_click != null && <>
              <div><dt>Кнопка попала на экран</dt><dd>{rate(group.shown, group.learners)}</dd></div>
              <div><dt>Нажали на кнопку</dt><dd>{rate(group.clicked, group.shown)}</dd></div>
              <div><dt>Купили после нажатия</dt><dd>{rate(group.after_click, group.clicked)}</dd></div>
            </>}
            <div><dt>Завершили бесплатный урок среди начавших</dt><dd>{rate(group.free_completed, group.free_started)}</dd></div>
            <div><dt>Вернулись на 7-й день</dt><dd>{rate(group.day_seven_returns, group.learners)}</dd></div>
            <div><dt>Известные расходы на голос</dt><dd>{group.voice_priced ? number.format(group.voice_credits) + " кр." : "Нет данных"}</dd></div>
            <div><dt>Запросы с известной ценой</dt><dd>{group.voice_priced} из {group.voice_calls}</dd></div>
          </dl> : <p>Пока нет участников с полным периодом наблюдения.</p>}
        </section>;
      })}
    </div>
    <p>Показ учитываем, когда видна хотя бы половина кнопки или пользователь нажал её. Покупка после нажатия не доказывает, что на неё повлияло предложение. Одна голосовая проверка может включать несколько запросов AI.</p>
  </section>;
}

const topicNames: Record<string, string> = {
  restaurant: "Ресторан", work: "Работа", travel: "Путешествие", exam: "Экзамен",
  "small-talk": "Знакомство", hotel: "Отель", shopping: "Покупки", doctor: "У врача",
  "job-interview": "Собеседование", bank: "Банк и оплата",
};

function SceneChoices({ scenes, title }: { scenes: Record<string, number>; title: string }) {
  const topics = Object.entries(scenes).sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return <section aria-label={title}>
    <h3>{title}</h3>
    {topics.length ? <dl className="owner-finance owner-topics">
      {topics.map(([topic, count]) => <div key={topic}><dt>{topicNames[topic]}</dt><dd>{number.format(count)}</dd></div>)}
    </dl> : <p>Пока нет данных о выборе сцен.</p>}
    <p>Число учеников по каждой теме. Переходы из маршрута не учитываются.</p>
  </section>;
}

function RouteReport({ routes: r }: { routes: Routes }) {
  const rate = (value: number, base: number) => base ? percent.format(value / base) + " · " + value + " из " + base : "Нет данных";
  return <section aria-label="Учебные маршруты">
    <div className="owner-tools"><h3>Учебные маршруты</h3><span>Английский · русский интерфейс</span></div>
    <div className="owner-split">
      <section>
        <h3>Завершили среди начавших в вебе</h3>
        <dl className="owner-finance">
          <div><dt>Маршрут «Поездка»</dt><dd>{rate(r.travel_completed, r.travel_started)}</dd></div>
          <div><dt>Обычный урок</dt><dd>{rate(r.lesson_completed, r.lesson_started)}</dd></div>
        </dl>
        <h3>После «Поездки»</h3>
        <dl className="owner-finance">
          <div><dt>Открыли ответ при повторении</dt><dd>{rate(r.travel_review, r.travel_completed)}</dd></div>
          <div><dt>Перешли в «Ресторан»</dt><dd>{rate(r.travel_scene, r.travel_completed)}</dd></div>
        </dl>
      </section>
      <SceneChoices scenes={r.scenes} title="Выбор сцен в веб-каталоге" />
    </div>
    {r.android && <div className="owner-split">
      <div>
        <section aria-label="Поездка на Android">
          <h3>«Поездка» на Android</h3>
          {r.android.travel_started ? <dl className="owner-finance">
            <div><dt>Завершили маршрут</dt><dd>{rate(r.android.travel_completed, r.android.travel_started)}</dd></div>
            <div><dt>Открыли ответ при повторении</dt><dd>{rate(r.android.travel_review, r.android.travel_completed)}</dd></div>
            <div><dt>Перешли в «Ресторан»</dt><dd>{rate(r.android.travel_scene, r.android.travel_completed)}</dd></div>
          </dl> : <p>За этот период нет данных о старте маршрута на Android.</p>}
        </section>
        {r.android.lesson_started !== undefined && r.android.lesson_completed !== undefined &&
          <section aria-label="Обычный урок на Android">
            <h3>Обычный урок на Android</h3>
            <dl className="owner-finance">
              <div><dt>Получили проверку среди начавших</dt><dd>{rate(r.android.lesson_completed, r.android.lesson_started)}</dd></div>
            </dl>
          </section>}
        <p>Действия без сети попадают в отчёт при синхронизации.</p>
      </div>
      {r.android.scenes && <SceneChoices scenes={r.android.scenes} title="Выбор сцен на Android" />}
    </div>}
    <p>Веб и Android считаются отдельно. Ученик учитывается один раз в каждом показателе. Для «Поездки» считаем три верных ответа после открытия маршрута, для урока — проверенный ответ после получения задания. Начало и результат должны попасть в один период.</p>
  </section>;
}

function Report({ data }: { data: Overview }) {
  const [metric, setMetric] = useState<Metric>("active");
  const { days, retention: r, tracking_since: since } = data;
  const sum = (field: Exclude<keyof Day, "date">, covered = days) => covered.reduce((n, day) => n + day[field], 0);
  const trackingTime = Date.parse(since);
  const trackingDay = Number.isFinite(trackingTime) ? new Date(trackingTime).toISOString().slice(0, 10) : "";
  const paymentKnown = (day: Day) => Boolean(trackingDay) && day.date >= trackingDay;
  const paymentDays = days.filter(paymentKnown);
  const partialPayments = paymentDays.length > 0 && (paymentDays.length < days.length || trackingTime > Date.parse(days[0].date));
  const priced = sum("ai_priced");
  const known = (d: Day) => {
    if (metric === "ai_credits") return d.ai_priced > 0;
    return (metric !== "rub_kopecks" && metric !== "stars") || paymentKnown(d);
  };
  const chartDays = days.filter(known);
  const peak = chartDays.length ? Math.max(...chartDays.map(day => day[metric])) : 0;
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
          <div><dt>ЮKassa</dt><dd>{paymentDays.length ? money.format(sum("rub_kopecks", paymentDays) / 100) : "Нет данных"}</dd></div>
          <div><dt>Telegram Stars</dt><dd>{paymentDays.length ? number.format(sum("stars", paymentDays)) + " XTR" : "Нет данных"}</dd></div>
          <div><dt>OpenRouter</dt><dd>{priced ? number.format(sum("ai_credits")) + " кр." : "Нет данных"}</dd></div>
        </dl>
        <p>{paymentDays.length ? `Платежей по данным учёта — ${sum("payments", paymentDays)}. Суммы до комиссий и возвратов.` : "Нет данных о платежах за выбранный период."} Цена известна для {priced} из {sum("ai_calls")} ответов AI.</p>
        {partialPayments && <p>Учтена только часть выбранного периода.</p>}
        <small>{trackingDay ? `Учёт с ${new Date(trackingTime).toLocaleString("ru-RU", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC` : "Начало учёта неизвестно"}</small>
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
    {data.routes && <RouteReport routes={data.routes} />}
    {data.premium_transfer && <TransferReport groups={data.premium_transfer} enabled={Boolean(data.premium_transfer_enabled)} />}
    <div className="owner-tools">
      <h3>Динамика</h3><span>{first} — {last} · UTC</span>
    </div>
    <div className="owner-switch" role="group" aria-label="Показатель графика">
      {metrics.map(key => <button key={key} type="button" aria-pressed={metric === key}
        onClick={() => setMetric(key)}>{series[key]}</button>)}
    </div>
    <div className="owner-plot" role="img" aria-label={series[metric] + " за " + days.length + " дней. Значения в таблице ниже."}>
      {days.map(day => <div key={day.date} title={shortDate(day.date) + " · " + label(day)}>
        <span style={{ height: (known(day) && peak > 0 ? 100 * day[metric] / peak : 0) + "%" }} data-known={known(day)} />
      </div>)}
    </div>
    <div className="owner-axis"><span>{first}</span>
      <span>Пик · {chartDays.length ? format(metric, peak) : "—"}</span>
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
