export type PaystackCheckoutConfig = {
  publicKey: string;
  email: string;
  amount: number;
  currency: string;
  reference: string;
  subaccountCode: string;
  metadata: {
    custom_fields: Array<{
      display_name: string;
      variable_name: string;
      value?: string | number;
    }>;
  };
};

export type PaystackWebhookPayload = {
  event?: string;
  data?: {
    id?: string | number;
    reference?: string;
    status?: string;
    amount?: number;
    currency?: string;
    subaccount?:
      | string
      | {
          subaccount_code?: string;
        }
      | null;
  };
};
