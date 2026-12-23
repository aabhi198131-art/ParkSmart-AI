import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SlotGrid from '../components/SlotGrid'
import { DemandBadge, ErrorState } from '../components/ui'
import type { Slot } from '../types'

const slot = (id: number, status: Slot['status'], bookable: boolean): Slot => ({
  id, location_id: 1, location_name: 'Test', slot_number: `C${id}`, vehicle_type: 'car', status, bookable,
  unavailable_reason: bookable ? null : 'Already booked', booking: null,
})

describe('ErrorState', () => {
  it('shows the message and calls retry', () => {
    const retry = vi.fn()
    render(<ErrorState message="Backend unreachable" onRetry={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Backend unreachable')
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    expect(retry).toHaveBeenCalledOnce()
  })
})

describe('DemandBadge', () => {
  it('renders a text label for the level', () => {
    render(<DemandBadge level="critical" />)
    expect(screen.getByText(/critical/i)).toBeInTheDocument()
  })
})

describe('SlotGrid', () => {
  it('only lets drivers select bookable slots', () => {
    const onSelect = vi.fn()
    render(<SlotGrid slots={[slot(1, 'available', true), slot(2, 'occupied', false), slot(3, 'available', false)]} onSelect={onSelect} />)
    const free = screen.getByRole('button', { name: /Slot C1/ })
    const occupied = screen.getByRole('button', { name: /Slot C2/ })
    const booked = screen.getByRole('button', { name: /Slot C3.*not bookable/ })
    expect(occupied).toBeDisabled()
    expect(booked).toBeDisabled()
    fireEvent.click(free)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
  })
})
