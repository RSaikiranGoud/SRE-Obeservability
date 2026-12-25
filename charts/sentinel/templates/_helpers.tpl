{{- define "sentinel.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "sentinel.image" -}}
{{- $img := .image -}}
{{- if $img.digest -}}
{{ printf "%s:%s@%s" $img.repository $img.tag $img.digest }}
{{- else -}}
{{ printf "%s:%s" $img.repository $img.tag }}
{{- end -}}
{{- end -}}
