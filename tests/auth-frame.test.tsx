import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keys, saved } from '../src/api';
import { ForgotPasswordPage, LoginPage } from '../src/manage/AuthPages';
import { StaffProvider } from '../src/manage/session';

/* The redesigned sign-in pages: same fields and calls as before, with the brand panel, Caps Lock hint and links. */
const FUTURE = { v7_startTransition: true, v7_relativeSplatPath: true };
const reply = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  saved.clear(keys.staff);
});

function show(path = '/manage/login') {
  return render(
    <StaffProvider>
      <MemoryRouter future={FUTURE} initialEntries={[path]}>
        <Routes>
          <Route path="/manage/login" element={<LoginPage />} />
          <Route path="/manage/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/" element={<p>Homepage</p>} />
        </Routes>
      </MemoryRouter>
    </StaffProvider>,
  );
}

describe('staff sign-in page', () => {
  it('shows the brand panel, a way home and the password reset link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply({ message: 'OK', data: null }, 200)));
    show();
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByText('One workspace.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Home/ })).toHaveAttribute('href', '/');
    fireEvent.click(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Reset your password' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back to sign in' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
  });

  it('warns about Caps Lock in the password field only', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply({ message: 'OK', data: null }, 200)));
    show();
    const email = await screen.findByLabelText(/^Email/);
    fireEvent.keyDown(email, { key: 'A', modifierCapsLock: true });
    expect(screen.queryByText('Caps Lock is on')).toBeNull();
    const password = screen.getByLabelText(/^Password/);
    fireEvent.keyDown(password, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Caps Lock is on')).toBeInTheDocument();
    fireEvent.keyUp(password, { key: 'CapsLock', modifierCapsLock: false });
    expect(screen.queryByText('Caps Lock is on')).toBeNull();
  });

  it('shows the server\'s message after a wrong password and lets the person try again', async () => {
    const fetchMock = vi.fn(async () => reply({ message: 'The e-mail or password is not correct.', data: null, error: { code: 'UNAUTHORIZED' } }, 401));
    vi.stubGlobal('fetch', fetchMock);
    show();
    fireEvent.change(await screen.findByLabelText(/^Email/), { target: { value: 'asha@example.test' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'wrong-password-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('The e-mail or password is not correct.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled());
    const login = fetchMock.mock.calls.filter((c) => String((c as unknown[])[0]).endsWith('/manage/auth/login'));
    expect(login).toHaveLength(1);
    expect(saved.get(keys.staff)).toBeNull();
  });
});
