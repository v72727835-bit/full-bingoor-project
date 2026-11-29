import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { getErrorMessage } from '../api/client';
import { updateProfile } from '../api/user';
import { useAuth } from '../context/AuthContext';
import { space } from '../theme';
import { Button } from '../ui/Button';
import { Txt } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The customer's GST number, right under the tip (Blinkit-style). Saved on their profile; the invoice prints it under their name. */
export function GstBox() {
  const { user, applyUser } = useAuth();
  const toast = useToast();
  const saved = user?.gstin ?? '';
  const [gst, setGst] = useState(saved);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  useEffect(() => setGst(saved), [saved]);
  if (!user) return null;
  const clean = gst.trim().toUpperCase();

  const save = async () => {
    setError(undefined);
    if (clean && !GSTIN.test(clean)) {
      setError('Enter a valid 15-character GST number, e.g. 09ABCDE1234F1Z5');
      return;
    }
    setBusy(true);
    try {
      applyUser(await updateProfile({ gstin: clean }));
      toast.success(clean ? 'GST number saved. It will show on your invoice.' : 'GST number removed');
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: space.lg }}>
      <Txt variant="h3" style={{ marginBottom: space.xs }}>
        GST number (optional)
      </Txt>
      <Txt variant="caption" tone="muted" style={{ marginBottom: space.sm }}>
        Add your GST number and it is printed on your invoice, just under your name.
      </Txt>
      <TextField
        placeholder="e.g. 09ABCDE1234F1Z5"
        autoCapitalize="characters"
        maxLength={15}
        value={gst}
        error={error}
        onChangeText={(v) => setGst(v.toUpperCase().replace(/[^0-9A-Z]/g, ''))}
      />
      <Button label={busy ? 'Saving…' : 'Save GST number'} variant="secondary" size="sm" loading={busy} disabled={busy || clean === saved} onPress={save} style={{ marginTop: space.sm }} />
    </View>
  );
}
