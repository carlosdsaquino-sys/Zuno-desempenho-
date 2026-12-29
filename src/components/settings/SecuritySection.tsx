import { memo, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Info, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Field, TextInput } from '@/components/ui';
import { playErrorSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { SettingsSectionHeader } from './SectionHeader';

const MIN_PASSWORD_LENGTH = 6;

/** Never log, persist or include password values in messages. */
function passwordErrorMessage(error: { message?: string; status?: number }, needsReauth: boolean): string {
  const raw = (error.message ?? '').toLowerCase();
  if (needsReauth && (raw.includes('invalid') || raw.includes('expired') || raw.includes('otp') || raw.includes('code'))) {
    return 'Código de verificação inválido ou expirado. Solicite um novo código e tente novamente.';
  }
  if (needsReauth || raw.includes('reauthenticat') || raw.includes('nonce') || error.status === 422 && raw.includes('verification')) {
    return 'Por segurança, confirme sua identidade com o código enviado ao seu e-mail.';
  }
  if (raw.includes('weak password') || raw.includes('password should be') || raw.includes('at least')) {
    return `A nova senha não atende aos requisitos de segurança (mínimo de ${MIN_PASSWORD_LENGTH} caracteres).`;
  }
  if (raw.includes('too many requests') || raw.includes('rate limit')) {
    return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  }
  if (raw.includes('invalid login credentials') || raw.includes('invalid credentials')) {
    return 'A senha atual está incorreta.';
  }
  if (raw.includes('network') || raw.includes('fetch')) {
    return 'Não foi possível conectar ao Supabase. Verifique sua conexão.';
  }
  return error.message || 'Não foi possível alterar a senha. Tente novamente.';
}

function needsReauthentication(message: string): boolean {
  const normalized = message.toLowerCase();
  return normalized.includes('reauthenticat') || normalized.includes('nonce') || normalized.includes('secure password change');
}

function Feedback({ kind, children }: { kind: 'error' | 'success' | 'info'; children: string }) {
  const Icon = kind === 'error' ? AlertCircle : kind === 'success' ? CheckCircle2 : Info;
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed animate-fade-in',
        kind === 'error' && 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300',
        kind === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300',
        kind === 'info' && 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-200'
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  visible,
  onToggle,
  disabled,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  visible: boolean;
  onToggle: () => void;
  disabled: boolean;
  placeholder?: string;
}) {
  return (
    <Field label={label} required>
      <div className="relative">
        <TextInput
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          className="pr-11"
        />
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          className="sigep-icon-btn absolute right-2 top-1/2 -translate-y-1/2"
          aria-label={visible ? 'Ocultar senha' : 'Visualizar senha'}
          title={visible ? 'Ocultar senha' : 'Visualizar senha'}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </Field>
  );
}

export const SecuritySection = memo(function SecuritySection() {
  const { profile, session, demoMode, notify } = useApp();

  // Memory-only: never use useFormDraft, console logs or audit records for passwords.
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpRequired, setOtpRequired] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);

  // O som de erro acompanha a confirmação do feedback inline (sucesso já vem do notify).
  useEffect(() => {
    if (feedback?.kind === 'error') playErrorSound();
  }, [feedback]);

  const clearFields = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setOtp('');
    setOtpRequired(false);
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
  };

  const sendVerificationCode = async (): Promise<boolean> => {
    setSendingCode(true);
    try {
      const { error } = await supabase.auth.reauthenticate();
      if (error) {
        setFeedback({ kind: 'error', text: passwordErrorMessage(error, false) });
        return false;
      }
      setOtpRequired(true);
      setFeedback({
        kind: 'info',
        text: 'Enviamos um código de verificação para o e-mail da sua conta. Informe o código abaixo para concluir a alteração.',
      });
      return true;
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível enviar o código de verificação. Tente novamente.' });
      return false;
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    if (demoMode || !session?.user) {
      setFeedback({ kind: 'error', text: 'A alteração de senha requer uma sessão autenticada.' });
      return;
    }
    if (!currentPassword && !otpRequired) {
      setFeedback({ kind: 'error', text: 'Informe a senha atual.' });
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setFeedback({ kind: 'error', text: `A nova senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }
    if (currentPassword && newPassword === currentPassword) {
      setFeedback({ kind: 'error', text: 'A nova senha deve ser diferente da senha atual.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ kind: 'error', text: 'A confirmação não corresponde à nova senha.' });
      return;
    }
    if (otpRequired && !otp.trim()) {
      setFeedback({ kind: 'error', text: 'Informe o código de verificação enviado ao seu e-mail.' });
      return;
    }

    setSaving(true);
    try {
      // 1) Validate the current password against Supabase Auth before any password update.
      if (!otpRequired) {
        const email = session.user.email ?? profile?.email ?? '';
        if (!email) {
          setFeedback({ kind: 'error', text: 'Não foi possível identificar o e-mail da conta autenticada.' });
          return;
        }
        const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
        if (verifyError) {
          setFeedback({ kind: 'error', text: 'A senha atual está incorreta. Verifique e tente novamente.' });
          return;
        }
      }

      // 2) Official Supabase Auth password update, with nonce when secure password change is enabled.
      const attributes = otpRequired
        ? { password: newPassword, nonce: otp.trim() }
        : { password: newPassword };
      const { error: updateError } = await supabase.auth.updateUser(attributes);

      if (updateError && !otpRequired && needsReauthentication(updateError.message)) {
        const sent = await sendVerificationCode();
        if (sent) {
          // Keep the validated values in memory for the OTP step; nothing is persisted.
          setFeedback({
            kind: 'info',
            text: 'Confirme sua identidade com o código enviado ao seu e-mail e clique novamente em "Alterar senha".',
          });
        }
        return;
      }

      if (updateError) {
        setFeedback({ kind: 'error', text: passwordErrorMessage(updateError, otpRequired) });
        return;
      }

      clearFields();
      setFeedback({ kind: 'success', text: 'Senha alterada com sucesso. Use a nova senha no próximo acesso.' });
      notify('success', 'Senha alterada com sucesso.');
    } catch {
      setFeedback({ kind: 'error', text: 'Não foi possível alterar a senha. Verifique sua conexão e tente novamente.' });
    } finally {
      setSaving(false);
    }
  };

  const requirementsMet = newPassword.length >= MIN_PASSWORD_LENGTH;
  const confirmationMet = confirmPassword.length > 0 && newPassword === confirmPassword;

  return (
    <form onSubmit={handleSubmit} className="sigep-panel p-5 sm:p-6" noValidate>
      <SettingsSectionHeader
        title="Alterar senha"
        description="Sua senha é validada e atualizada diretamente pelo Supabase Auth. Nenhuma senha é gravada em logs ou no histórico de atividades."
      />

      {feedback && <div className="mb-5"><Feedback kind={feedback.kind}>{feedback.text}</Feedback></div>}

      <div className="grid gap-4 sm:grid-cols-2">
        <PasswordInput
          label="Senha atual"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
          visible={showCurrent}
          onToggle={() => setShowCurrent((v) => !v)}
          disabled={saving || otpRequired}
          placeholder="Digite sua senha atual"
        />
        <PasswordInput
          label="Nova senha"
          value={newPassword}
          onChange={setNewPassword}
          autoComplete="new-password"
          visible={showNew}
          onToggle={() => setShowNew((v) => !v)}
          disabled={saving}
          placeholder={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
        />
        <PasswordInput
          label="Confirmar nova senha"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
          visible={showConfirm}
          onToggle={() => setShowConfirm((v) => !v)}
          disabled={saving}
          placeholder="Repita a nova senha"
        />
        {otpRequired && (
          <Field label="Código de verificação" required>
            <TextInput
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Código enviado ao e-mail"
              disabled={saving || sendingCode}
            />
          </Field>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span className={cn('inline-flex items-center gap-1.5', requirementsMet && 'text-emerald-600 dark:text-emerald-400')}>
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Mínimo de {MIN_PASSWORD_LENGTH} caracteres
        </span>
        <span className={cn('inline-flex items-center gap-1.5', confirmationMet && 'text-emerald-600 dark:text-emerald-400')}>
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Confirmação idêntica à nova senha
        </span>
        {otpRequired && (
          <button
            type="button"
            onClick={() => void sendVerificationCode()}
            disabled={sendingCode || saving}
            className="font-medium text-brand-600 hover:underline dark:text-brand-300 disabled:opacity-60"
          >
            {sendingCode ? 'Enviando código...' : 'Reenviar código'}
          </button>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-5 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => { clearFields(); setFeedback(null); }}
          disabled={saving || (!currentPassword && !newPassword && !confirmPassword && !otp)}
          className="sigep-btn-secondary"
        >
          Limpar campos
        </button>
        <button type="submit" disabled={saving} className="sigep-btn-primary disabled:opacity-60">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
          {saving ? 'Alterando senha...' : 'Alterar senha'}
        </button>
      </div>

      <p className="mt-4 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <KeyRound className="h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-300" />
        A alteração afeta somente a conta autenticada e não altera o perfil de acesso de outros usuários.
      </p>
    </form>
  );
});
