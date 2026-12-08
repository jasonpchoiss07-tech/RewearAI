export interface PickupInformation {
  fullName: string;
  email: string;
  whatsapp: string;
  address: string;
}

export const emptyPickupInformation: PickupInformation = {
  fullName: "",
  email: "",
  whatsapp: "",
  address: "",
};

export type PickupErrors = Partial<Record<keyof PickupInformation, string>>;
