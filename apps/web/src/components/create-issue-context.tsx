"use client";

import * as React from "react";

export type CreateIssueOptions = {
  teamId?: string;
  projectId?: string;
  parentIssueId?: string;
  /** The Workflow state to start in, when the team has it. */
  status?: string;
  /** Seed the form from this issue's field values. */
  cloneFromIssueId?: string;
} | null;

type CreateIssueContextValue = {
  open: boolean;
  options: CreateIssueOptions;
  openCreateIssue: (options?: CreateIssueOptions) => void;
  closeCreateIssue: () => void;
};

const CreateIssueContext = React.createContext<CreateIssueContextValue | null>(
  null
);

export function CreateIssueProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [options, setOptions] = React.useState<CreateIssueOptions>(null);

  const openCreateIssue = React.useCallback(
    (opts?: CreateIssueOptions) => {
      setOptions(opts ?? null);
      setOpen(true);
    },
    []
  );

  const closeCreateIssue = React.useCallback(() => {
    setOpen(false);
    setOptions(null);
  }, []);

  const value = React.useMemo<CreateIssueContextValue>(
    () => ({
      open,
      options,
      openCreateIssue,
      closeCreateIssue,
    }),
    [open, options, openCreateIssue, closeCreateIssue]
  );

  return (
    <CreateIssueContext.Provider value={value}>
      {children}
    </CreateIssueContext.Provider>
  );
}

export function useCreateIssue() {
  const ctx = React.useContext(CreateIssueContext);
  if (!ctx) {
    throw new Error("useCreateIssue must be used within a CreateIssueProvider");
  }
  return ctx;
}
