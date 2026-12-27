export interface BillingEvent {
  id: string;
  type: 'subscription.updated' | 'subscription.cancelled';
  data: {
    customerId: string;
    plan: 'free' | 'pro' | 'team';
    /** Unix time in seconds. */
    periodEnd: number;
  };
}
