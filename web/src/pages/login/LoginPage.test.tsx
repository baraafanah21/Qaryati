import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { renderAt } from '../../test/render';
import { LoginPage } from './LoginPage';

describe('LoginPage', () => {
  it('shows the credentials message inline, including the lockout rule', async () => {
    const login = vi.fn(() =>
      Promise.reject(new ApiError({ status: 401, code: 'INVALID_CREDENTIALS' })),
    );
    renderAt(<LoginPage />, { path: '/login', auth: { login } });

    await userEvent.type(screen.getByLabelText('البريد الإلكتروني'), 'a@b.test');
    await userEvent.type(screen.getByLabelText('كلمة السر'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('البريد أو كلمة السر غير صحيحة');
    expect(alert).toHaveTextContent('ربع ساعة');
    expect(login).toHaveBeenCalledWith('a@b.test', 'wrong-password');
  });

  it('shows each field error next to its field', async () => {
    const register = vi.fn(() =>
      Promise.reject(
        new ApiError({
          status: 400,
          code: 'VALIDATION_FAILED',
          fieldErrors: [{ field: 'password', code: 'TOO_SHORT', message: 'x' }],
        }),
      ),
    );
    renderAt(<LoginPage />, { path: '/login', auth: { register } });

    await userEvent.click(screen.getByRole('tab', { name: 'حساب جديد' }));
    await userEvent.type(screen.getByLabelText('البريد الإلكتروني'), 'a@b.test');
    await userEvent.type(screen.getByLabelText('كلمة السر'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'أنشئ الحساب وادخل' }));

    const password = screen.getByLabelText('كلمة السر');
    await waitFor(() => expect(password).toHaveAttribute('aria-invalid', 'true'));
    expect(password).toHaveAccessibleDescription(/النص أقصر من المسموح/);
  });

  it('goes back to `next` after signing in', async () => {
    const { router } = renderAt(<LoginPage />, {
      path: '/login?next=%2Fdone',
      auth: { login: () => Promise.resolve() },
    });
    await userEvent.type(screen.getByLabelText('البريد الإلكتروني'), 'a@b.test');
    await userEvent.type(screen.getByLabelText('كلمة السر'), 'secret-password');
    await userEvent.click(screen.getByRole('button', { name: 'دخول' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/done'));
  });

  it('switches tabs with the arrow keys', async () => {
    renderAt(<LoginPage />, { path: '/login' });
    screen.getByRole('tab', { name: 'تسجيل الدخول' }).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'حساب جديد' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'حساب جديد' })).toHaveFocus();
  });
});
