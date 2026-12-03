import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  registrationDefaults,
  registrationSchema,
  type RegistrationValues,
} from "../schemas/registration.schema";

type RegistrationCredentials = { password: string; confirmation: string };
const emptyCredentials: RegistrationCredentials = { password: "", confirmation: "" };
const RegistrationCredentialsContext = createContext<[
  RegistrationCredentials,
  Dispatch<SetStateAction<RegistrationCredentials>>,
] | null>(null);

export function useRegistrationCredentials() {
  const context = useContext(RegistrationCredentialsContext);
  if (!context) throw new Error("RegistrationFormProvider is required");
  return context;
}

export function RegistrationFormProvider({
  children,
}: {
  children: ReactNode;
}) {
  const form = useForm<RegistrationValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: registrationDefaults,
    shouldUnregister: false,
    reValidateMode: "onChange",
  });

  const credentials = useState(emptyCredentials);
  return (
    <FormProvider {...form}>
      <RegistrationCredentialsContext.Provider value={credentials}>
        {children}
      </RegistrationCredentialsContext.Provider>
    </FormProvider>
  );
}
