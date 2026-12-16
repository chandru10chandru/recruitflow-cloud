import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../pages/LandingPage.js';
import { SignUpPage } from '../pages/auth/SignUpPage.js';
import { JobFormPage } from '../pages/jobs/JobFormPage.js';
import { PublicJobDetailPage } from '../pages/public/PublicJobDetailPage.js';

vi.mock('@clerk/react', () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: false,
    getToken: vi.fn().mockResolvedValue('mock-token'),
  }),
  useSignUp: () => ({
    signUp: {
      status: 'empty',
      unverifiedFields: [],
      password: vi.fn().mockResolvedValue({ error: null }),
      sso: vi.fn().mockResolvedValue({ error: null }),
      verifications: {
        sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
        verifyEmailCode: vi.fn().mockResolvedValue({ error: null }),
      },
      finalize: vi.fn().mockResolvedValue(undefined),
    },
    errors: { fields: {}, global: null },
    fetchStatus: 'idle',
  }),
  useSignIn: () => ({
    signIn: {
      status: 'empty',
      password: vi.fn().mockResolvedValue({ error: null }),
      sso: vi.fn().mockResolvedValue({ error: null }),
      mfa: {
        sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
        verifyEmailCode: vi.fn().mockResolvedValue({ error: null }),
      },
      finalize: vi.fn().mockResolvedValue(undefined),
    },
    errors: { fields: {}, global: null },
    fetchStatus: 'idle',
  }),
  UserButton: () => <div data-testid="clerk-user-btn" />,
  UserProfile: () => <div data-testid="clerk-user-profile" />,
  HandleSSOCallback: () => <div />,
}));

function renderWithQuery(ui: React.ReactElement, initialEntries = ['/']) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Frontend Pages & Workflows', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders LandingPage with RecruitFlow branding, CloudFront video, and zero legacy Halden/Aurora text', () => {
    const { container } = renderWithQuery(<LandingPage />);
    expect(screen.getAllByText('RecruitFlow').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Explore Careers/i)).toBeInTheDocument();

    const videoSource = container.querySelector('video source');
    expect(videoSource?.getAttribute('src')).toContain('cloudfront.net');

    const text = container.textContent ?? '';
    expect(text).not.toMatch(/Halden|OCEANEX|Nordhavn|Aurora|port operators/i);
  });

  it('renders light-mode SignUpPage connected to Clerk with password visibility toggle', () => {
    const { container } = renderWithQuery(<SignUpPage />, ['/sign-up']);
    expect(screen.getByText('Create Recruiter Account')).toBeInTheDocument();
    expect(screen.getByText('Join RecruitFlow')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Aurora/i);

    const passwordInput = screen.getByPlaceholderText('Create a strong password') as HTMLInputElement;
    expect(passwordInput.type).toBe('password');
    fireEvent.click(screen.getByLabelText('Show password'));
    expect(passwordInput.type).toBe('text');
  });

  it('validates 100-point rubric weights in JobFormPage before API submission', async () => {
    renderWithQuery(<JobFormPage />, ['/jobs/new']);
    const weightInputs = screen.getAllByRole('spinbutton');
    fireEvent.change(weightInputs[0]!, { target: { value: '90' } });
    fireEvent.click(screen.getByText('Create & Publish Job'));

    expect(
      await screen.findByText(/Screening rubric weights must total exactly 100/i)
    ).toBeInTheDocument();
  });

  it('requires explicit consent on PublicJobDetailPage and submits application cleanly', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { applicationId: 'app_123', jobTitle: 'Backend Engineer' },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            _id: 'job_1',
            title: 'Backend Engineer',
            slug: 'backend-engineer',
            department: 'Engineering',
            location: 'Remote',
            employmentType: 'FULL_TIME',
            description: 'Build distributed APIs.',
            requiredSkills: ['Node.js', 'MongoDB'],
            preferredSkills: [],
            requiredExperience: '3+ years',
            qualifications: [],
            organization: { name: 'Acme Corp', slug: 'acme' },
          },
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithQuery(
      <Routes>
        <Route path="/careers/:slug" element={<PublicJobDetailPage />} />
      </Routes>,
      ['/careers/backend-engineer']
    );

    expect(await screen.findByText('Backend Engineer')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Jordan Taylor'), {
      target: { value: 'Jordan Taylor' },
    });
    fireEvent.change(screen.getByPlaceholderText('jordan@example.com'), {
      target: { value: 'jordan@example.com' },
    });

    // Submit without consent -> validation banner
    fireEvent.click(screen.getByRole('button', { name: /Submit Application/i }));
    expect(
      await screen.findByText(/Please provide explicit consent/i)
    ).toBeInTheDocument();

    // Check consent and submit
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Submit Application/i }));

    await waitFor(() => {
      expect(screen.getByText('Application Received')).toBeInTheDocument();
      expect(screen.getByText('app_123')).toBeInTheDocument();
    });
  });
});
