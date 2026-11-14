{{/*
Generate MinIO full name.
*/}}
{{- define "minio.fullname" -}}
{{- .Release.Name }}-minio
{{- end -}}