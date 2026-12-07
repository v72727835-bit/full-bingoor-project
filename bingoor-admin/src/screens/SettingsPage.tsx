import React, { useEffect, useState } from 'react';
import { changeMyPassword, disableTwoFactor, enableTwoFactor, fetchMe, startTwoFactor, updateMe } from '../api/admin';
import { getErrorMessage, tokens } from '../api/client';
import { API_URL } from '../config';
import { IconCheck, IconSettings, IconShield } from '../components/icons';
import { Badge, Button, Card, ErrorBanner, Field, formatDate } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useStats } from '../context/StatsContext';
import { AdminUser } from '../types';

export default function SettingsPage() {
  const { user } = useAuth();
  const { stats, lastUpdated } = useStats();
  const [me, setMe] = useState<(AdminUser & { lastLoginAt?: string; createdAt?: string; twoFactorEnabled?: boolean }) | null>(null);

  const [profile, setProfile] = useState({ name: '', email: '', phone: '' });
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    fetchMe()
      .then((u) => {
        setMe(u);
        setProfile({ name: u.name ?? '', email: u.email ?? '', phone: u.phone ?? '' });
      })
      .catch((err) => setProfileErr(getErrorMessage(err)));
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileErr('');
    setProfileMsg('');
    try {
      const updated = await updateMe(profile);
      setMe((m) => (m ? { ...m, ...updated } : m));
      tokens.save(tokens.access ?? '', { ...(tokens.user as object), ...updated });
      setProfileMsg('Profile saved. Refresh to see the new name in the corner.');
    } catch (err) {
      setProfileErr(getErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr('');
    setPwMsg('');
    if (pw.next.length < 8) return setPwErr('New password must be at least 8 characters.');
    if (pw.next !== pw.confirm) return setPwErr('The two new passwords do not match.');
    setSavingPw(true);
    try {
      const res = await changeMyPassword(pw.current, pw.next);
      tokens.save(res.accessToken, tokens.user ?? undefined);
      setPw({ current: '', next: '', confirm: '' });
      setPwMsg('Password changed. Other devices have been signed out.');
    } catch (err) {
      setPwErr(getErrorMessage(err));
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <div className="page-subtitle">Manage your administrator account and review this panel's connection details.</div>
        </div>
      </div>

      <div className="grid grid-2">
        <Card title="Your profile" icon={<IconSettings size={16} />}>
          <form onSubmit={saveProfile}>
            <ErrorBanner message={profileErr} />
            {profileMsg && (
              <div className="error-banner" style={{ background: 'var(--ok-soft)', borderColor: 'rgba(46,212,122,.3)', color: '#9ff0c4' }}>
                {profileMsg}
              </div>
            )}
            <Field label="Name">
              <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
            </Field>
            <div className="field-row">
              <Field label="Email">
                <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
              </Field>
              <Field label="Phone">
                <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? 'Saving…' : 'Save profile'}
              </Button>
              <Badge tone="danger">{(me?.role ?? user?.role ?? 'admin').toUpperCase()}</Badge>
            </div>
            {me?.lastLoginAt && (
              <div className="cell-muted" style={{ marginTop: 12 }}>
                Last login {formatDate(me.lastLoginAt)}
                {me.createdAt ? ` · account created ${formatDate(me.createdAt)}` : ''}
              </div>
            )}
          </form>
        </Card>

        <TwoStepCard enabled={!!me?.twoFactorEnabled} onChange={(on) => setMe((m) => (m ? { ...m, twoFactorEnabled: on } : m))} />

        <Card title="Password" icon={<IconShield size={16} />}>
          <form onSubmit={savePassword}>
            <ErrorBanner message={pwErr} />
            {pwMsg && (
              <div className="error-banner" style={{ background: 'var(--ok-soft)', borderColor: 'rgba(46,212,122,.3)', color: '#9ff0c4' }}>
                {pwMsg}
              </div>
            )}
            <Field label="Current password">
              <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
            </Field>
            <div className="field-row">
              <Field label="New password">
                <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
              </Field>
              <Field label="Confirm new password">
                <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
              </Field>
            </div>
            <Button type="submit" disabled={savingPw}>
              {savingPw ? 'Updating…' : 'Change password'}
            </Button>
            <div className="cell-muted" style={{ marginTop: 12 }}>
              Changing it signs out every other device using this account.
            </div>
          </form>
        </Card>
      </div>

      <div className="grid grid-2">
        <Card title="Connection" icon={<IconCheck size={16} />}>
          <InfoRow label="API endpoint" value={API_URL} />
          <InfoRow label="Panel version" value="Bingoor Admin v2 · future-ready build" />
          <InfoRow label="Data refreshed" value={lastUpdated ? formatDate(lastUpdated.toISOString()) : '—'} />
          <InfoRow label="Auto refresh" value="Every 60 seconds, plus whenever you return to this tab" />
        </Card>

        <Card title="Platform summary" icon={<IconSettings size={16} />}>
          <InfoRow label="Products" value={stats ? `${stats.products.active} active of ${stats.products.total}` : '—'} />
          <InfoRow label="Categories" value={stats ? String(stats.categories) : '—'} />
          <InfoRow label="Shops" value={stats ? String(stats.shops) : '—'} />
          <InfoRow
            label="Accounts"
            value={
              stats
                ? Object.entries(stats.usersByRole ?? {})
                    .map(([r, c]) => `${c.total} ${r}`)
                    .join(' · ')
                : '—'
            }
          />
          <InfoRow label="Orders" value={stats ? `${stats.orders.total} all-time` : '—'} />
        </Card>
      </div>
    </>
  );
}

function OkBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="error-banner" style={{ background: 'var(--ok-soft)', borderColor: 'rgba(46,212,122,.3)', color: '#9ff0c4' }}>
      {message}
    </div>
  );
}

/** Two-step login: after the password, a 6-digit code from an authenticator app on the admin's phone. */
function TwoStepCard({ enabled, onChange }: { enabled: boolean; onChange: (on: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (task: () => Promise<void>) => {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setErr(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const digits = (v: string) => v.replace(/[^\d]/g, '').slice(0, 6);

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await startTwoFactor(password);
      setSetup({ secret: r.secret, qrSvg: r.qrSvg });
      setPassword('');
    });
  };
  const confirm = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await enableTwoFactor(code);
      setSetup(null);
      setCode('');
      onChange(true);
      setMsg('Two-step login is on. From now on you will be asked for the code after your password.');
    });
  };
  const turnOff = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await disableTwoFactor(password, code);
      setPassword('');
      setCode('');
      onChange(false);
      setMsg('Two-step login is off.');
    });
  };

  return (
    <Card title="Two-step login" icon={<IconShield size={16} />}>
      <ErrorBanner message={err} />
      <OkBanner message={msg} />
      {enabled ? (
        <form onSubmit={turnOff}>
          <div style={{ marginBottom: 12 }}>
            <Badge tone="success">On</Badge> <span className="cell-muted">Signing in needs your password and the code from your authenticator app.</span>
          </div>
          <div className="field-row">
            <Field label="Password">
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <Field label="Current 6-digit code">
              <input value={code} onChange={(e) => setCode(digits(e.target.value))} inputMode="numeric" autoComplete="one-time-code" required />
            </Field>
          </div>
          <Button type="submit" variant="ghost" disabled={busy}>{busy ? 'Turning off…' : 'Turn off two-step login'}</Button>
        </form>
      ) : setup ? (
        <form onSubmit={confirm}>
          <div className="cell-muted" style={{ marginBottom: 10 }}>
            1. Open Google Authenticator (or Microsoft Authenticator, Authy) on your phone and scan this code.
          </div>
          <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrSvg)}`} alt="QR code for your authenticator app" width={200} height={200} style={{ background: '#fff', borderRadius: 8, display: 'block' }} />
          <div className="cell-muted" style={{ margin: '10px 0' }}>
            Can&apos;t scan? Enter this key instead: <code style={{ userSelect: 'all', wordBreak: 'break-all' }}>{setup.secret}</code>
          </div>
          <Field label="2. Type the 6-digit code the app shows">
            <input value={code} onChange={(e) => setCode(digits(e.target.value))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required />
          </Field>
          <Button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Turn on'}</Button>{' '}
          <Button type="button" variant="ghost" onClick={() => { setSetup(null); setCode(''); }}>Cancel</Button>
        </form>
      ) : (
        <form onSubmit={start}>
          <div className="cell-muted" style={{ marginBottom: 12 }}>
            Adds a second lock to the admin login: even with your password, nobody can sign in without the code from your phone.
          </div>
          <Field label="Your password">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Button type="submit" disabled={busy}>{busy ? 'Starting…' : 'Set up two-step login'}</Button>
          <div className="cell-muted" style={{ marginTop: 12 }}>
            Lost the phone later? Running the create-admin script on the server for your account turns it off.
          </div>
        </form>
      )}
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 14, justifyContent: 'space-between', padding: '9px 0', borderBottom: '1px solid var(--border)' }}>
      <span className="cell-muted">{label}</span>
      <span style={{ textAlign: 'right', wordBreak: 'break-all', fontWeight: 600, fontSize: 13 }}>{value}</span>
    </div>
  );
}
