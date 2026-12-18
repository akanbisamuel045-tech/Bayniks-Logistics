import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NewShipmentForm } from '../components/NewShipmentForm';
import { ThemeProvider } from '../components/ThemeProvider';

// Mock Next.js navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Stage 5: New Shipment Booking & Nigerian Landmark Form', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('1. renders Sender, Recipient, and Package details sections with accessible labels', () => {
    render(
      <ThemeProvider>
        <NewShipmentForm />
      </ThemeProvider>
    );

    expect(screen.getByText('1. Sender Information')).toBeDefined();
    expect(screen.getByText('2. Recipient Information')).toBeDefined();
    expect(screen.getByText('3. Package Details & Handling')).toBeDefined();

    expect(screen.getByLabelText(/Full Name \/ Company/i)).toBeDefined();
    expect(screen.getByLabelText(/Pickup Street Address/i)).toBeDefined();
    expect(screen.getByLabelText(/Recipient Name/i)).toBeDefined();
    expect(screen.getByLabelText(/Delivery Destination Address/i)).toBeDefined();
    expect(screen.getByLabelText(/What are you sending\?/i)).toBeDefined();
  });

  it('2. omits parcel size tier selector and computes baseline Kobo fare breakdown', () => {
    render(
      <ThemeProvider>
        <NewShipmentForm />
      </ThemeProvider>
    );

    // Base (₦3,500) + Insurance (₦200) = ₦3,700.00 (no package tier surcharge)
    expect(screen.getByText('₦3,700.00')).toBeDefined();
    expect(screen.queryByText(/Select Package Tier/i)).toBeNull();
  });

  it('3. dynamically adds Fragile and Priority surcharge addons', () => {
    render(
      <ThemeProvider>
        <NewShipmentForm />
      </ThemeProvider>
    );

    // Initial total: ₦3,700.00
    expect(screen.getByText('₦3,700.00')).toBeDefined();

    // Toggle Fragile (+₦300)
    const fragileCheckbox = screen.getByLabelText(/Fragile Handling/i);
    fireEvent.click(fragileCheckbox);
    expect(screen.getByText('₦4,000.00')).toBeDefined();

    // Toggle Express Priority (+₦500)
    const priorityCheckbox = screen.getByLabelText(/Express Priority/i);
    fireEvent.click(priorityCheckbox);
    expect(screen.getByText('₦4,500.00')).toBeDefined();
  });

  it('4. enforces mandatory Nigerian landmark validation on pickup location', () => {
    render(
      <ThemeProvider>
        <NewShipmentForm />
      </ThemeProvider>
    );

    const pickupLandmarkInput = screen.getByLabelText(/Nearest Landmark \/ Bus Stop/i);
    fireEvent.change(pickupLandmarkInput, { target: { value: '' } });

    const submitBtn = screen.getByRole('button', { name: /Review & Confirm Booking/i });
    fireEvent.submit(submitBtn.closest('form')!);

    expect(
      screen.getByText(/Mandatory Nigerian Landmark required for Pickup location/i)
    ).toBeDefined();
  });

  it('5. enforces mandatory Nigerian landmark validation on dropoff location', () => {
    render(
      <ThemeProvider>
        <NewShipmentForm />
      </ThemeProvider>
    );

    const dropoffLandmarkInput = screen.getByLabelText(/Nearest Landmark \/ Gate Code/i);
    fireEvent.change(dropoffLandmarkInput, { target: { value: '' } });

    const submitBtn = screen.getByRole('button', { name: /Review & Confirm Booking/i });
    fireEvent.submit(submitBtn.closest('form')!);

    expect(
      screen.getByText(/Mandatory Nigerian Landmark required for Drop-off location/i)
    ).toBeDefined();
  });

  it('6. invokes onProceedToConfirmation with full payload and integer Kobo fare upon valid submit', () => {
    const onProceedMock = vi.fn();

    render(
      <ThemeProvider>
        <NewShipmentForm onProceedToConfirmation={onProceedMock} />
      </ThemeProvider>
    );

    const submitBtn = screen.getByRole('button', { name: /Review & Confirm Booking/i });
    fireEvent.click(submitBtn);

    expect(onProceedMock).toHaveBeenCalledWith(
      expect.objectContaining({
        senderName: 'Kainul Designs',
        pickupAddress: expect.stringContaining('Yaba'),
        pickupLandmark: expect.stringContaining('Ozone Cinemas'),
        recipientName: 'Michael Chen',
        dropoffAddress: expect.stringContaining('Adeola Odeku'),
        dropoffLandmark: expect.stringContaining('Zenith Bank'),
        packageSize: 'medium',
        totalFareKobo: 370000, // ₦3,700.00 (no parcel size surcharge)
      })
    );
  });

  it('7. triggers onOpenMapPicker when map buttons are clicked', () => {
    const onMapPickerMock = vi.fn();

    render(
      <ThemeProvider>
        <NewShipmentForm onOpenMapPicker={onMapPickerMock} />
      </ThemeProvider>
    );

    const mapBtns = screen.getAllByRole('button', { name: /Map/i });
    expect(mapBtns.length).toBe(2);

    fireEvent.click(mapBtns[0]!);
    expect(onMapPickerMock).toHaveBeenCalledWith('pickup');

    fireEvent.click(mapBtns[1]!);
    expect(onMapPickerMock).toHaveBeenCalledWith('dropoff');
  });
});
