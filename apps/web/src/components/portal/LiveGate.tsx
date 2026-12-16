"use client";

import React from "react";
import { PortalLayout } from "@/components/layout/PortalLayout";
import { ComingSoonLive } from "@/components/portal/ComingSoonLive";
import { isOperationAvailable, type CapabilityKey } from "@/lib/api/capabilities";
import type { Role } from "@/lib/domain/types";

interface LiveGateProps {
  /** The operation the page needs to load its data. */
  operation: CapabilityKey;
  /** Same roles the page passes to PortalLayout, so access rules stay identical. */
  allowedRoles: Role[];
  children: React.ReactNode;
}

/**
 * Renders the page only when its primary operation is backed in the current mode.
 * In live mode, pages whose operations do not exist in the backend yet show
 * ComingSoonLive instead, and their data-loading body is never mounted (so no API call).
 * In mock mode every operation is available, so the page renders unchanged.
 */
export function LiveGate({ operation, allowedRoles, children }: LiveGateProps) {
  if (isOperationAvailable(operation)) {
    return <>{children}</>;
  }
  return (
    <PortalLayout allowedRoles={allowedRoles}>
      <ComingSoonLive />
    </PortalLayout>
  );
}
