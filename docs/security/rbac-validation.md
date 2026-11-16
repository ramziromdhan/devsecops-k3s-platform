# Kubernetes RBAC Validation

## Environment
- Namespace: devsecops-prod
- Cluster: K3s
- Validation: kubectl auth can-i

## ServiceAccounts
| ServiceAccount | Created | Automount token |
|---|---|---|
| auth-service-sa | Yes | false |
| app-service-sa | Yes | false |
| file-service-sa | Yes | false |
| gateway-sa | Yes | false |

## Deployment association
| Deployment | ServiceAccount |
|---|---|
| auth-service | auth-service-sa |
| app-service | app-service-sa |
| file-service | file-service-sa |
| gateway | default |
| app-db | default |
| auth-db | default |

## Roles and RoleBindings
- Namespaced Roles: none found.
- Namespaced RoleBindings: none found.
- No additional permissions were granted to the four tested ServiceAccounts.

## Authorization tests

Tests performed with `kubectl auth can-i` using each ServiceAccount identity.

| ServiceAccount | get pods | get secrets | create pods |
|---|---|---|---|
| auth-service-sa | no | no | no |
| app-service-sa | no | no | no |
| file-service-sa | no | no | no |
| gateway-sa | no | no | no |

## Conclusion
The four tested ServiceAccounts are denied the tested Kubernetes API operations in
`devsecops-prod`. This confirms least-privilege behavior for these operations.

No Roles or RoleBindings were added because the tested microservices do not
currently require these Kubernetes API permissions.

Note: gateway-sa exists but the gateway Deployment currently uses the default
ServiceAccount. The database Deployments also use the default ServiceAccount.
This should be reviewed separately as a hardening improvement.
