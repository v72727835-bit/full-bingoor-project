import React, { useEffect, useState } from 'react';
import { fetchCategories, fetchFestivalMenu, fetchProducts, fetchSettings, fetchStandardCategories, saveSettings } from '../api/admin';
import { getErrorMessage } from '../api/client';
import { Button, CenterSpinner, ErrorBanner, Field } from '../components/ui';
import { Category, Product, Settings, StandardCategory } from '../types';

type Save = (patch: Record<string, unknown>) => Promise<void>;
const num = (v: string) => (v === '' ? 0 : Number(v));

/**
 * Everything that changes what a customer pays or sees at checkout: the three
 * delivery times, the distance-based charges, the hidden cart-points rule,
 * the listing filters and the customer-care number.
 */
export default function DeliveryPricingPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => {
    fetchSettings().then(setSettings).catch((e) => setError(getErrorMessage(e)));
  }, []);

  const save: Save = async (patch) => {
    setError('');
    try {
      setSettings(await saveSettings(patch as Partial<Settings>));
      setSaved('Saved');
      setTimeout(() => setSaved(''), 2000);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (!settings) return error ? <ErrorBanner message={error} /> : <CenterSpinner />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Delivery &amp; pricing</h1>
          <div className="page-subtitle">
            Delivery times, distance-based charges, the cart-points rule, listing filters and the customer-care number.
          </div>
        </div>
        {saved && <span className="badge badge-success">{saved}</span>}
      </div>
      <ErrorBanner message={error} />
      <SlotsCard settings={settings} onSave={save} />
      <PricingCard settings={settings} onSave={save} />
      <PointsCard settings={settings} onSave={save} />
      <PaymentOptionsCard settings={settings} onSave={save} />
      <FiltersCard settings={settings} onSave={save} />
    </>
  );
}

/* ------------------------------ delivery times ----------------------------- */

function SlotsCard({ settings, onSave }: { settings: Settings; onSave: Save }) {
  const [slots, setSlots] = useState(settings.deliverySlots ?? []);
  const [twoHour, setTwoHour] = useState(settings.twoHourCharge ?? { enabled: false, amount: 0 });
  const [phone, setPhone] = useState(settings.supportPhone ?? '');
  const [google, setGoogle] = useState(settings.googleReviewUrl ?? '');
  const [busy, setBusy] = useState(false);
  const enabledCount = slots.filter((s) => s.enabled).length;

  const submit = async () => {
    setBusy(true);
    await onSave({ deliverySlots: slots, twoHourCharge: twoHour, supportPhone: phone.trim(), googleReviewUrl: google.trim() });
    setBusy(false);
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 18 }}>
      <h2 className="card-title">Delivery times</h2>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        Rename any of the three times, or switch one off. A switched-off time disappears everywhere and the others spread out to fill the row.
      </div>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        <b>Point 18:</b> the <b>1st</b> time is also the delivery time shown in the website header and on the home page and listings. Type anything,
        e.g. &ldquo;19 minutes&rdquo;, &ldquo;2 hour&rdquo; or &ldquo;Next day&rdquo;. The cart still shows each customer their real time by distance
        (the rows in &ldquo;Distance-based delivery pricing&rdquo; below).
      </div>
      {slots.map((s, i) => (
        <div key={s.key} className="row-flex" style={{ marginBottom: 8 }}>
          <span className="stat-label" style={{ width: 40 }}>
            {i + 1}
            {['st', 'nd', 'rd'][i]}
          </span>
          <input
            value={s.label}
            maxLength={30}
            onChange={(e) => setSlots((cur) => cur.map((x, j) => (i === j ? { ...x, label: e.target.value } : x)))}
            style={{ flex: 1 }}
          />
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={s.enabled}
              disabled={s.enabled && enabledCount === 1}
              onChange={(e) => setSlots((cur) => cur.map((x, j) => (i === j ? { ...x, enabled: e.target.checked } : x)))}
            />
            <span>Show</span>
          </label>
        </div>
      ))}

      <div className="field-row" style={{ marginTop: 14 }}>
        <Field label="Charge for the 2 hour delivery">
          <div className="checkbox-row" style={{ height: 38 }}>
            <input
              id="two-on"
              type="checkbox"
              checked={twoHour.enabled}
              onChange={(e) => setTwoHour({ ...twoHour, enabled: e.target.checked })}
            />
            <label htmlFor="two-on" style={{ marginBottom: 0 }}>
              Charge extra for 2 hour delivery
            </label>
          </div>
        </Field>
        <Field label="Extra amount (₹)">
          <input type="number" min={0} value={twoHour.amount} disabled={!twoHour.enabled} onChange={(e) => setTwoHour({ ...twoHour, amount: num(e.target.value) })} />
        </Field>
      </div>

      <Field label="Customer care number (shown in the cart header)">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 9876543210" maxLength={20} />
      </Field>

      <Field label="Google review link (customers are asked to rate us here after delivery)">
        <input value={google} onChange={(e) => setGoogle(e.target.value)} placeholder="https://g.page/r/…/review" maxLength={500} />
      </Field>

      <div className="modal-actions">
        <Button onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save delivery times'}
        </Button>
      </div>
    </div>
  );
}

/* --------------------------- distance-based pricing ------------------------ */

function PricingCard({ settings, onSave }: { settings: Settings; onSave: Save }) {
  // Rows saved before each row had its own time show what they used to promise (up to 15 km same day, else next day).
  const [p, setP] = useState({
    ...settings.pricing,
    bands: [...(settings.pricing?.bands ?? [])]
      .sort((a, b) => a.upToKm - b.upToKm)
      .map((band) => {
        const days = typeof band.days === 'number' ? band.days : band.upToKm <= 15 ? 0 : 1;
        return { ...band, days, deliveryText: band.deliveryText ?? (days === 0 ? '19 minute delivery' : days === 1 ? 'Next day delivery' : `${days} days delivery`) };
      }),
  });
  const [rowError, setRowError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => {
    fetchCategories().then(setCats).catch(() => setCats([]));
  }, []);
  const [stdRows, setStdRows] = useState<StandardCategory[]>([]);
  const [fest, setFest] = useState<{ name: string; sections: { title: string; items: { _id: string; name: string; unit?: string }[] }[] } | null>(null);
  useEffect(() => {
    fetchStandardCategories().then(setStdRows).catch(() => setStdRows([]));
    fetchFestivalMenu().then(setFest).catch(() => setFest(null));
  }, []);
  type FarKey = 'beyondCategories' | 'beyondStandardCategories' | 'beyondProducts';
  const farCats = (p.beyondCategories ?? []).map(String);
  const farRows = (p.beyondStandardCategories ?? []).map(String);
  const farProducts = (p.beyondProducts ?? []).map(String);
  const toggle = (key: FarKey, id: string, on: boolean) =>
    setP((cur) => {
      const list = (cur[key] ?? []).map(String).filter((x) => x !== id);
      return { ...cur, [key]: on ? [...list, id] : list };
    });
  const toggleFar = (id: string, on: boolean) => toggle('beyondCategories', id, on);
  // Groups, then their sub- and child categories, indented under them.
  const ordered = cats
    .filter((c) => c.level === 1)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .flatMap((g) => {
      const subs = cats.filter((c) => c.parent === g._id).sort((a, b) => a.sortOrder - b.sortOrder);
      return [g, ...subs.flatMap((sc) => [sc, ...cats.filter((c) => c.parent === sc._id).sort((a, b) => a.sortOrder - b.sortOrder)])];
    });
  const setBand = (i: number, patch: Partial<Settings['pricing']['bands'][number]>) =>
    setP((cur) => ({ ...cur, bands: cur.bands.map((b, j) => (i === j ? { ...b, ...patch } : b)) }));

  const submit = async () => {
    // Nearest first; every row needs its own "up to" km and a delivery time.
    const bands = [...p.bands].sort((a, b) => a.upToKm - b.upToKm).map((b) => ({ ...b, nextDay: (b.days ?? 0) > 0, deliveryText: (b.deliveryText ?? '').trim() }));
    const clash = bands.find((b, i) => i > 0 && b.upToKm === bands[i - 1].upToKm);
    if (clash) return setRowError(`Two rows end at ${clash.upToKm} km. Give each row a different "Up to (km)".`);
    // Same-day rows use the 1st delivery time box; only next-day and longer rows need their own text.
    const blank = bands.find((b) => (b.days ?? 0) > 0 && !b.deliveryText);
    if (blank) return setRowError(`Type the delivery time for the row up to ${blank.upToKm} km (e.g. "Next day delivery").`);
    setRowError('');
    setBusy(true);
    await onSave({ pricing: { ...p, bands } });
    setP((cur) => ({ ...cur, bands }));
    setBusy(false);
  };
  const sortedKm = [...p.bands].map((b) => b.upToKm).sort((a, b) => a - b);
  const fromKm = (upTo: number) => {
    const before = sortedKm.filter((k) => k < upTo);
    return before.length ? before[before.length - 1] : 0;
  };
  const lastKm = sortedKm.length ? sortedKm[sortedKm.length - 1] : 0;
  const firstSlot = settings.deliverySlots?.find((x) => x.enabled && x.label?.trim())?.label ?? '19 minute delivery';

  return (
    <div className="card card-pad" style={{ marginBottom: 18 }}>
      <h2 className="card-title">Distance-based delivery pricing</h2>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        Each row is one distance range from the warehouse to the customer (by road): from the previous row&apos;s km up to this row&apos;s km. Everything in the row applies to customers at that distance, on the website and the app: the <b>delivery time</b> they see (exactly as you type it), the minimum shopping, free-delivery amount, delivery fee, red order and the Cart points needed. Add as many rows as you like (e.g. 30-35 km, 35-40 km). A <b>handling fee</b> is always added. Every row needs its <b>minimum shopping</b> before an order can be placed; the <b>delivery fee</b> is charged until the <b>free delivery</b> amount is reached. <b>Same-day rows</b> (Days = Same day) show the <b>1st delivery time</b> from the Delivery times box above (e.g. &ldquo;19 minute delivery&rdquo;, &ldquo;2 hour delivery&rdquo;) in the header, the cart and under every product, on the app and the website. Customers further than the last row ({lastKm} km) get the long-distance rules below and their orders go only to riders marked &ldquo;long distance&rdquo;.
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>From (km)</th>
              <th>Up to (km)</th>
              <th title="What customers at this distance see, e.g. 19 minutes / Next day delivery">Delivery time shown</th>
              <th title="Used for order dates and the long-distance lane: 0 = same day">Days</th>
              <th>Minimum shopping ₹</th>
              <th>Free delivery above ₹</th>
              <th>Delivery fee ₹</th>
              <th>Red order</th>
              <th title="Cart points the basket must reach before checkout. Blank = the Cart points target below; 0 = none.">Points needed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {p.bands.map((b, i) => (
              <tr key={i}>
                <td className="cell-muted">{fromKm(b.upToKm)}</td>
                <td><input type="number" min={1} value={b.upToKm} onChange={(e) => setBand(i, { upToKm: num(e.target.value) })} style={{ width: 80 }} /></td>
                <td>
                  {(b.days ?? 0) === 0 ? (
                    <span className="cell-muted" title="Same-day rows show the 1st delivery time from the Delivery times box above">
                      {firstSlot} <small>(1st delivery time)</small>
                    </span>
                  ) : (
                    <input value={b.deliveryText ?? ''} maxLength={40} placeholder="Next day delivery" onChange={(e) => setBand(i, { deliveryText: e.target.value })} style={{ width: 160 }} />
                  )}
                </td>
                <td>
                  <select value={b.days ?? 0} onChange={(e) => setBand(i, { days: num(e.target.value) })}>
                    <option value={0}>Same day</option>
                    <option value={1}>Next day</option>
                    {[2, 3, 4, 5, 6, 7].map((d) => (
                      <option key={d} value={d}>{d} days</option>
                    ))}
                  </select>
                </td>
                <td><input type="number" min={0} value={b.minOrder} title="Customers at this distance must shop at least this much before they can order." onChange={(e) => setBand(i, { minOrder: num(e.target.value) })} style={{ width: 100 }} /></td>
                <td><input type="number" min={0} value={b.freeAbove} onChange={(e) => setBand(i, { freeAbove: num(e.target.value) })} style={{ width: 100 }} /></td>
                <td><input type="number" min={0} value={b.fee} onChange={(e) => setBand(i, { fee: num(e.target.value) })} style={{ width: 80 }} /></td>
                <td><input type="checkbox" checked={b.redOrder} onChange={(e) => setBand(i, { redOrder: e.target.checked })} /></td>
                <td>{b.upToKm === Math.min(...p.bands.map((x) => x.upToKm)) ? <span className="cell-muted" title="The first row never needs Cart points">Not needed</span> : <input type="number" min={0} value={b.points ?? ''} placeholder="default" onChange={(e) => setBand(i, { points: e.target.value === '' ? null : num(e.target.value) })} style={{ width: 90 }} />}</td>
                <td>
                  <Button variant="ghost" size="sm" onClick={() => setP((cur) => ({ ...cur, bands: cur.bands.filter((_, j) => j !== i) }))} disabled={p.bands.length <= 1}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rowError ? <div className="cell-muted" style={{ color: 'var(--danger, #dc2626)', marginTop: 8 }}>{rowError}</div> : null}
      <div style={{ marginTop: 8 }}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setP((cur) => {
              const sorted = [...cur.bands].sort((a, b) => a.upToKm - b.upToKm);
              const last = sorted[sorted.length - 1] ?? { upToKm: 0, minOrder: 199, freeAbove: 199, fee: 39, nextDay: false, redOrder: false, deliveryText: '19 minute delivery', days: 0 };
              return { ...cur, bands: [...sorted, { ...last, upToKm: last.upToKm + 5 }] };
            })
          }
        >
          + Add distance row
        </Button>
      </div>

      <div className="field-row" style={{ marginTop: 14 }}>
        <Field label="Handling fee, always charged (₹)">
          <input type="number" min={0} value={p.handlingFee} onChange={(e) => setP({ ...p, handlingFee: num(e.target.value) })} />
        </Field>
        <Field label={`Long distance (over ${lastKm} km): delivery time shown`}>
          <input value={p.beyondDeliveryText ?? ''} maxLength={40} placeholder={`${p.beyondDays ?? 3} days delivery`} onChange={(e) => setP({ ...p, beyondDeliveryText: e.target.value })} />
        </Field>
        <Field label="Long distance: days">
          <select value={p.beyondDays ?? 3} onChange={(e) => setP({ ...p, beyondDays: num(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7, 10, 15].map((d) => (
              <option key={d} value={d}>{d === 1 ? 'Next day' : `${d} days`}</option>
            ))}
          </select>
        </Field>
        <Field label="Long distance: minimum shopping (₹)">
          <input type="number" min={0} value={p.beyondMinOrder} onChange={(e) => setP({ ...p, beyondMinOrder: num(e.target.value) })} />
        </Field>
        <Field label="Long distance: delivery fee only for products WITHOUT their own charge (₹, blank = last row's fee)">
          <input type="number" min={0} value={p.beyondFee ?? ''} onChange={(e) => setP({ ...p, beyondFee: e.target.value === '' ? undefined : num(e.target.value) })} placeholder="e.g. 80" />
          <div className="cell-muted" style={{ marginTop: 4, fontSize: 12 }}>
            The delivery charge after {lastKm} km is now set on each product (Products → &ldquo;Delivery charges after 30 km&rdquo;). This box is used only when none of the products in the cart has one.
          </div>
        </Field>
        <Field label="Long distance: points needed (blank = last row's)">
          <input type="number" min={0} value={p.beyondPoints ?? ''} onChange={(e) => setP({ ...p, beyondPoints: e.target.value === '' ? null : num(e.target.value) })} placeholder="e.g. 180" />
        </Field>
      </div>

      <div className="field-row">
        <Field label="Long distance: cash on delivery">
          <div className="checkbox-row" style={{ height: 38 }}>
            <input
              id="beyond-cod"
              type="checkbox"
              checked={p.beyondCodDisabled}
              onChange={(e) => setP({ ...p, beyondCodDisabled: e.target.checked })}
            />
            <label htmlFor="beyond-cod" style={{ marginBottom: 0 }}>
              Refuse COD past the last distance row
            </label>
          </div>
        </Field>
        <Field label="Message shown when COD is refused">
          <input
            value={p.beyondCodMessage}
            onChange={(e) => setP({ ...p, beyondCodMessage: e.target.value })}
            maxLength={200}
            placeholder='For long distance "COD" option is not available'
          />
        </Field>
      </div>
      <div className="page-subtitle" style={{ margin: '6px 0 10px' }}>
        <b>Long distance (point 37):</b> customers further than the last row see <b>only what you tick</b> in the three lists below - the ticked
        categories, the ticked standard-category rows and the ticked festival products. Leave all three lists unticked to show everything.
      </div>
      <Field label="Long distance: categories shown">
        <div className="page-subtitle" style={{ marginBottom: 8 }}>
          Tick only what long-distance customers should see. A group with nothing ticked inside it shows everything under it; as soon as you tick something inside it, only the ticked ones show.
        </div>
        <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, padding: 8 }}>
          {ordered.map((c) => (
            <label key={c._id} className="checkbox-row" style={{ paddingLeft: (c.level - 1) * 20, marginBottom: 4 }}>
              <input type="checkbox" checked={farCats.includes(c._id)} onChange={(e) => toggleFar(c._id, e.target.checked)} />
              <span style={{ fontWeight: c.level === 1 ? 700 : 400 }}>{c.name}</span>
            </label>
          ))}
        </div>
      </Field>
      <Field label="Long distance: standard category rows shown">
        <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, padding: 8 }}>
          {stdRows.length === 0 ? <span className="cell-muted">No standard categories yet.</span> : null}
          {stdRows.map((r) => (
            <label key={r._id} className="checkbox-row" style={{ marginBottom: 4 }}>
              <input type="checkbox" checked={farRows.includes(r._id)} onChange={(e) => toggle('beyondStandardCategories', r._id, e.target.checked)} />
              <span>
                {r.name} <span className="cell-muted">({r.position === 'top' ? 'top' : 'bottom'} of home)</span>
              </span>
            </label>
          ))}
        </div>
      </Field>
      <Field label={`Long distance: ${fest?.name || 'festival'} menu products shown`}>
        <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, padding: 8 }}>
          {!fest || fest.sections.length === 0 ? <span className="cell-muted">The festival menu has no products yet.</span> : null}
          {fest?.sections.map((sec) => (
            <div key={sec.title} style={{ marginBottom: 8 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>{sec.title}</div>
              {sec.items.map((it) => (
                <label key={it._id} className="checkbox-row" style={{ paddingLeft: 20, marginBottom: 4 }}>
                  <input type="checkbox" checked={farProducts.includes(it._id)} onChange={(e) => toggle('beyondProducts', it._id, e.target.checked)} />
                  <span>
                    {it.name} {it.unit ? <span className="cell-muted">({it.unit})</span> : null}
                  </span>
                </label>
              ))}
            </div>
          ))}
        </div>
      </Field>
      <div className="page-subtitle">Beyond the last row, long-distance delivery time and minimum shopping apply. Payment options follow each product&apos;s COD / online setting.</div>
      <div className="modal-actions">
        <Button onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save pricing'}
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------- cart points ------------------------------ */

function PointsCard({ settings, onSave }: { settings: Settings; onSave: Save }) {
  const [on, setOn] = useState(settings.cartPoints?.enabled ?? false);
  const [target, setTarget] = useState(settings.cartPoints?.target ?? 47);
  // A suggested product deleted later comes back as null; skip it rather than crash the page.
  const saved = (settings.cartPoints?.suggestions ?? [])
    .filter((x) => x != null)
    .map((x) => (typeof x === 'string' ? { _id: x, name: x.slice(-6), unit: '' } : x));
  const [ids, setIds] = useState<string[]>(saved.map((x) => x._id));
  const [names, setNames] = useState<Record<string, string>>(
    Object.fromEntries(saved.map((x) => [x._id, x.unit ? `${x.name} (${x.unit})` : x.name])),
  );
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Product[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!q.trim()) return setFound([]);
    const t = setTimeout(() => fetchProducts({ q, limit: 8 }).then((r) => setFound(r.items)).catch(() => undefined), 250);
    return () => clearTimeout(t);
  }, [q]);

  const submit = async () => {
    setBusy(true);
    await onSave({ cartPoints: { enabled: on, target, suggestions: ids } });
    setBusy(false);
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 18 }}>
      <h2 className="card-title">Cart points</h2>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        Each product size has a hidden point value (set it on the product, 0–50). Customers never see points. Checkout opens once the basket reaches the target.
        If it falls short, the products below are shown above “Proceed to payment” and one that closes the gap is added for the customer.
        Leave this off until points are set on your products, otherwise no one could check out.
      </div>
      <div className="field-row">
        <Field label="Rule">
          <div className="checkbox-row" style={{ height: 38 }}>
            <input id="pts-on" type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
            <label htmlFor="pts-on" style={{ marginBottom: 0 }}>
              Require the target before checkout
            </label>
          </div>
        </Field>
        <Field label="Target points">
          <input type="number" min={1} value={target} onChange={(e) => setTarget(num(e.target.value))} />
        </Field>
      </div>

      <div className="stat-label" style={{ margin: '10px 0 6px' }}>
        Top-up products ({ids.length})
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a product to add" style={{ width: '100%' }} />
      {found.length > 0 && (
        <div className="card" style={{ marginTop: 6 }}>
          {found.map((p) => (
            <div key={p._id} className="row-flex" style={{ padding: '6px 10px' }}>
              <span style={{ flex: 1 }}>
                {p.name} <span className="cell-muted">{p.unit} · {p.points ?? 0} pts</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={ids.includes(p._id)}
                onClick={() => {
                  setIds((cur) => [...cur, p._id]);
                  setNames((n) => ({ ...n, [p._id]: `${p.name} (${p.unit})` }));
                }}
              >
                {ids.includes(p._id) ? 'Added' : 'Add'}
              </Button>
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        {ids.map((id) => (
          <span key={id} className="badge badge-muted" style={{ marginRight: 6, marginBottom: 6, display: 'inline-flex', gap: 6 }}>
            {names[id] ?? id.slice(-6)}
            <button type="button" onClick={() => setIds((cur) => cur.filter((x) => x !== id))} aria-label="Remove" style={{ border: 0, background: 'none', cursor: 'pointer' }}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="modal-actions">
        <Button onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save cart points'}
        </Button>
      </div>
    </div>
  );
}

/* ---------------------------------- filters -------------------------------- */

const KIND_LABEL: Record<string, string> = {
  brand: 'Brand list',
  price: 'Price range',
  discount: 'Discount',
  rating: 'Customer rating',
  diet: 'Veg / Non-veg',
  stock: 'In stock only',
};

function FiltersCard({ settings, onSave }: { settings: Settings; onSave: Save }) {
  const [filters, setFilters] = useState(settings.filters ?? []);
  const [sortOn, setSortOn] = useState(settings.priceSortEnabled);
  const [busy, setBusy] = useState(false);

  const move = (i: number, d: -1 | 1) =>
    setFilters((cur) => {
      const next = [...cur];
      const j = i + d;
      if (j < 0 || j >= next.length) return cur;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const submit = async () => {
    setBusy(true);
    await onSave({ filters, priceSortEnabled: sortOn });
    setBusy(false);
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 18 }}>
      <h2 className="card-title">Listing filters</h2>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        The filters on category and search pages (across the top and down the left). Rename them, change their order, hide any, or add another of a kind.
        The “Low to high / High to low” price section sits apart with its on/off switch.
      </div>
      {filters.map((f, i) => (
        <div key={i} className="row-flex" style={{ marginBottom: 8 }}>
          <input
            value={f.label}
            maxLength={30}
            onChange={(e) => setFilters((cur) => cur.map((x, j) => (i === j ? { ...x, label: e.target.value } : x)))}
            style={{ flex: 1 }}
          />
          <span className="cell-muted" style={{ width: 130 }}>{KIND_LABEL[f.kind]}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={f.enabled} onChange={(e) => setFilters((cur) => cur.map((x, j) => (i === j ? { ...x, enabled: e.target.checked } : x)))} />
            <span>Show</span>
          </label>
          <Button variant="ghost" size="sm" onClick={() => move(i, -1)} disabled={i === 0}>↑</Button>
          <Button variant="ghost" size="sm" onClick={() => move(i, 1)} disabled={i === filters.length - 1}>↓</Button>
          <Button variant="ghost" size="sm" onClick={() => setFilters((cur) => cur.filter((_, j) => j !== i))}>Remove</Button>
        </div>
      ))}
      <div className="row-flex" style={{ marginTop: 6 }}>
        {(['brand', 'price', 'discount', 'rating', 'diet', 'stock'] as const).map((kind) => (
          <Button
            key={kind}
            variant="secondary"
            size="sm"
            onClick={() => setFilters((cur) => [...cur, { key: `${kind}-${cur.length + 1}`, label: KIND_LABEL[kind], kind, enabled: true }])}
          >
            + {KIND_LABEL[kind]}
          </Button>
        ))}
      </div>
      <div className="checkbox-row" style={{ marginTop: 14 }}>
        <input id="sort-on" type="checkbox" checked={sortOn} onChange={(e) => setSortOn(e.target.checked)} />
        <label htmlFor="sort-on" style={{ marginBottom: 0 }}>
          Show the “Low to high / High to low” price section
        </label>
      </div>
      <div className="modal-actions">
        <Button onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save filters'}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------ ways to pay (#36) ----------------------------- */

const PAY_DEFAULTS: NonNullable<Settings['paymentOptions']> = [
  { key: 'upi', label: 'UPI ID / UPI scanner', note: 'PhonePe, Google Pay, Paytm, BHIM, CRED UPI or any UPI app / scanner - free', enabled: true, pct: 0 },
  { key: 'cod', label: 'Cash on delivery', note: 'Free', enabled: true, pct: 0 },
  { key: 'debit', label: 'Debit card', enabled: true, pct: 0.4, highPct: 0.9, highFrom: 2000 },
  { key: 'netbanking', label: 'Net banking', enabled: true, pct: 1.8 },
  { key: 'credit', label: 'Credit card', enabled: true, pct: 2 },
  { key: 'rupay', label: 'RuPay debit card', note: 'Free', enabled: true, pct: 0 },
];

function PaymentOptionsCard({ settings, onSave }: { settings: Settings; onSave: Save }) {
  const [rows, setRows] = useState(() => PAY_DEFAULTS.map((d) => ({ ...d, ...(settings.paymentOptions?.find((s) => s.key === d.key) ?? {}) })));
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows((cur) => cur.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  const num = (v: string) => (v === '' ? undefined : Number(v));

  const submit = async () => {
    setBusy(true);
    await onSave({
      paymentOptions: rows.map((r) => ({
        ...r,
        note: r.note || undefined,
        highPct: r.highPct === undefined || Number.isNaN(r.highPct) ? undefined : r.highPct,
        highFrom: r.highFrom === undefined || Number.isNaN(r.highFrom) ? undefined : r.highFrom,
      })),
    });
    setBusy(false);
  };

  return (
    <div className="card card-pad" style={{ marginBottom: 18 }}>
      <h2 className="card-title">Ways to pay &amp; their charges</h2>
      <div className="page-subtitle" style={{ marginBottom: 14 }}>
        The six choices at checkout. The charge is a percent of the customer’s whole bill and is added to it as its own line (for example “Debit card
        charges ₹4”). “Higher %” replaces the normal percent once the bill reaches “from ₹” (debit card: 0.40% up to ₹1999, 0.90% from ₹2000).
        Online choices need Razorpay switched on under Login &amp; Payments.
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Show</th>
              <th>Name</th>
              <th>Message when picked</th>
              <th>Charge %</th>
              <th>Higher %</th>
              <th>From ₹</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} />
                </td>
                <td>
                  <input value={r.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} />
                </td>
                <td>
                  <input value={r.note ?? ''} maxLength={200} placeholder="Free" onChange={(e) => set(i, { note: e.target.value })} />
                </td>
                <td>
                  <input type="number" step="0.01" min={0} max={10} value={r.pct} onChange={(e) => set(i, { pct: Number(e.target.value) || 0 })} style={{ width: 80 }} />
                </td>
                <td>
                  <input type="number" step="0.01" min={0} max={10} value={r.highPct ?? ''} onChange={(e) => set(i, { highPct: num(e.target.value) })} style={{ width: 80 }} />
                </td>
                <td>
                  <input type="number" min={0} value={r.highFrom ?? ''} onChange={(e) => set(i, { highFrom: num(e.target.value) })} style={{ width: 100 }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions">
        <Button onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save ways to pay'}
        </Button>
      </div>
    </div>
  );
}
