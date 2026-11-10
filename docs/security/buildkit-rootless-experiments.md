# BuildKit Rootless — AppArmor et Seccomp

**Statut :** Construction locale et intégration GitLab CI validées. Le job `buildkit-auth` a réussi sur le Runner dédié `ramzi-buildkit-rootless` (pipeline verte, merge effectué).

**Objectif :** Construire les images des microservices sans utiliser `privileged = true`, puis permettre leur analyse de sécurité avec Trivy.

## 1. Environnement

| Élément | Valeur |
|---|---|
| Système | Ubuntu 24.04.5 LTS |
| Noyau | `7.0.0-42-generic` |
| Docker Engine | `29.9.3` |
| GitLab Runner | `19.5.3` |
| BuildKit | `v0.34.1-rootless` |
| RootlessKit | `3.2.0` |
| `kernel.apparmor_restrict_unprivileged_userns` | `1` |

## 2. AppArmor

Profil utilisé : `/etc/apparmor.d/rootlesskit`

Le profil contient notamment :

```text
profile rootlesskit /usr/bin/rootlesskit flags=(unconfined) {
    userns,
}
```

Avec `kernel.apparmor_restrict_unprivileged_userns = 1`, Ubuntu refuse la création d'espaces de noms utilisateur aux processus non confinés. Le profil `rootlesskit` contient la règle `userns,` pour autoriser cette opération.

**Limite :** `flags=(unconfined)` signifie que ce profil ne fournit pas un confinement AppArmor strict. Il ne doit donc pas être présenté comme un profil durci.

## 3. Seccomp

Le profil utilisé par le Runner est :

`ci/seccomp/buildkit-rootless.json`

**SHA-256 :**

```text
6966d952c14c8afaab2e6ee93a0706ac9c793d3b23ca58a78c674d9f4bf997b2
```

Le profil est dérivé du profil Seccomp Docker par défaut.

Les expérimentations ont montré que les restrictions sur les arguments de l'appel système `mount` empêchaient RootlessKit de partager le point de montage `/`.

La variante diagnostic a permis la construction en supprimant le filtrage des arguments dans la règle `mount` concernée.

**Limite :** cette règle est plus permissive. Le profil est fonctionnel dans le scénario testé, mais ne constitue pas une politique Seccomp durcie validée pour la production.

## 4. Runners GitLab

Trois Runners sont utilisés :

| Runner | Exécuteur | Rôle |
|---|---|---|
| `ramzi-ubuntu-k3s-runner` | Shell | Déploiement K3s, Runner protégé |
| `ramzi-docker-ci` | Docker | Tests et contrôles de sécurité |
| `ramzi-buildkit-rootless` | Docker | Construction des images avec BuildKit Rootless |

Le Runner de build utilise :

- `privileged = false`
- `apparmor=rootlesskit`
- `seccomp=/etc/gitlab-runner/seccomp/buildkit-rootless.json`

Les profils de sécurité du Runner de build sont isolés de ceux utilisés par les jobs de contrôle.

## 5. Intégration GitLab CI

Le job `buildkit-auth` est intégré dans le stage `build`.

Il utilise :

- BuildKit Rootless `v0.34.1`.
- Le Runner dédié avec le tag `build`.
- `BUILDKITD_FLAGS=--oci-worker-no-process-sandbox`.
- L'export de l'image au format OCI.

**Résultat :** le job a réussi dans GitLab CI et produit l'artefact :

```text
auth-service-oci.tar
```

L'artefact est conservé pendant 7 jours.

## 6. Limites et risques

- Le profil AppArmor utilisé n'assure pas un confinement strict.
- La règle `mount` du profil Seccomp diagnostic est permissive.
- `--oci-worker-no-process-sandbox` réduit l'isolation des processus du worker BuildKit.
- Le job de build s'exécute sur toutes les branches selon les règles actuelles de la pipeline. Un auteur autorisé à pousser une branche peut modifier son script. Ce choix est acceptable dans le contexte actuel d'un dépôt privé à un seul auteur, mais doit être réévalué pour un projet collaboratif.
- La construction des trois microservices et l'analyse Trivy des images construites restent à intégrer.

## 7. Prochaines étapes

1. Construire les images `auth-service`, `app-service` et `file-service`.
2. Analyser les images avec Trivy.
3. Générer les SBOM.
4. Signer les images avec Cosign.
5. Publier les images dans GitLab Container Registry.
6. Déployer les images sur K3s.

**Conclusion :** BuildKit Rootless est opérationnel dans GitLab CI sans mode privilégié. Les profils AppArmor et Seccomp utilisés présentent encore des limites de confinement qui doivent être prises en compte avant toute utilisation en production.