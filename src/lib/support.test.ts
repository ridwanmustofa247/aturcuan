import { describe, expect, it } from 'vitest';
import {
  canAdminAssignSupportTicket,
  canAdminReplyToSupportTicket,
  canWorkspaceRoleSeeTicket,
  generateSupportTicketNumber,
  isUnread,
  nextTicketStateAfterCustomerReply,
  priorityForPlan,
  validateSupportMessage,
  validateSupportSubject,
  workspaceTicketWhere,
} from './support';

describe('support ticket rules', () => {
  it('snapshots Business tickets as priority and leaves every other plan normal', () => {
    expect(priorityForPlan('BUSINESS')).toBe('BUSINESS');
    expect(priorityForPlan('PRO')).toBe('NORMAL');
    expect(priorityForPlan('FREE')).toBe('NORMAL');
  });

  it('lets owners and workspace admins see every workspace ticket', () => {
    expect(canWorkspaceRoleSeeTicket('OWNER', 'owner', 'creator')).toBe(true);
    expect(canWorkspaceRoleSeeTicket('ADMIN', 'admin', 'creator')).toBe(true);
  });

  it('limits staff and viewers to tickets they created', () => {
    expect(canWorkspaceRoleSeeTicket('STAFF', 'creator', 'creator')).toBe(true);
    expect(canWorkspaceRoleSeeTicket('STAFF', 'staff-2', 'creator')).toBe(false);
    expect(canWorkspaceRoleSeeTicket('VIEWER', 'viewer', 'creator')).toBe(false);
    expect(workspaceTicketWhere({
      companyId: 'company-1',
      userId: 'staff-2',
      role: 'STAFF',
    })).toEqual({ companyId: 'company-1', createdById: 'staff-2' });
  });

  it('lets support agents claim only their own tickets and blocks collisions', () => {
    expect(canAdminAssignSupportTicket({
      role: 'SUPPORT',
      actorUserId: 'agent-1',
      currentAssignedToId: null,
      nextAssignedToId: 'agent-1',
    })).toBe(true);
    expect(canAdminAssignSupportTicket({
      role: 'SUPPORT',
      actorUserId: 'agent-1',
      currentAssignedToId: null,
      nextAssignedToId: 'agent-2',
    })).toBe(false);
    expect(canAdminReplyToSupportTicket({
      role: 'SUPPORT',
      actorUserId: 'agent-1',
      assignedToId: 'agent-2',
    })).toBe(false);
    expect(canAdminReplyToSupportTicket({
      role: 'OPERATIONS',
      actorUserId: 'ops',
      assignedToId: 'agent-2',
    })).toBe(true);
  });

  it('reopens a resolved ticket when a customer replies', () => {
    const state = nextTicketStateAfterCustomerReply();
    expect(state.status).toBe('OPEN');
    expect(state.resolvedAt).toBeNull();
    expect(state.waitingSince).toBeInstanceOf(Date);
  });

  it('validates subject and message lengths', () => {
    expect(validateSupportSubject('abc').ok).toBe(false);
    expect(validateSupportSubject('Pembayaran belum aktif').ok).toBe(true);
    expect(validateSupportMessage('terlalu').ok).toBe(false);
    expect(validateSupportMessage('Pembayaran saya belum mengaktifkan plan.').ok).toBe(true);
  });

  it('tracks unread activity per user timestamp', () => {
    const activity = new Date('2026-07-30T10:00:00.000Z');
    expect(isUnread(null, activity)).toBe(true);
    expect(isUnread(new Date('2026-07-30T09:59:59.000Z'), activity)).toBe(true);
    expect(isUnread(new Date('2026-07-30T10:00:00.000Z'), activity)).toBe(false);
  });

  it('generates a recognizable non-sequential public ticket number', () => {
    expect(generateSupportTicketNumber(new Date('2026-07-30T00:00:00.000Z')))
      .toMatch(/^AC-260730-[0-9A-F]{6}$/);
  });
});
