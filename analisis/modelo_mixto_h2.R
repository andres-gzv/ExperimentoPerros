# Modelo logístico de efectos mixtos para H2 (estrato C✓M✗) y modelo global.
# Uso: Rscript modelo_mixto_h2.R respuestas_por_item.csv salida.txt
# Requiere el paquete lme4: install.packages("lme4")|

suppressMessages(library(lme4))
args <- commandArgs(trailingOnly = TRUE)
d <- read.csv(args[1])
d$acierto <- as.integer(as.logical(d$is_correct))
d$B <- as.integer(d$condicion == "B")

ajustar <- function(datos, etiqueta) {
  m <- glmer(acierto ~ B + (1 | experiment_id) + (1 | item), data = datos,
             family = binomial, control = glmerControl(optimizer = "bobyqa"))
  co <- summary(m)$coefficients
  vc <- as.data.frame(VarCorr(m))
  b <- co["B", "Estimate"]; se <- co["B", "Std. Error"]; z <- co["B", "z value"]
  c(
    sprintf("%s_n_obs=%d", etiqueta, nrow(datos)),
    sprintf("%s_beta=%.6f", etiqueta, b),
    sprintf("%s_se=%.6f", etiqueta, se),
    sprintf("%s_z=%.6f", etiqueta, z),
    sprintf("%s_p_unilateral=%.3e", etiqueta, pnorm(z, lower.tail = FALSE)),
    sprintf("%s_OR=%.4f", etiqueta, exp(b)),
    sprintf("%s_OR_ic_inf=%.4f", etiqueta, exp(b - 1.96 * se)),
    sprintf("%s_OR_ic_sup=%.4f", etiqueta, exp(b + 1.96 * se)),
    sprintf("%s_de_sujeto=%.4f", etiqueta, vc$sdcor[vc$grp == "experiment_id"]),
    sprintf("%s_de_item=%.4f", etiqueta, vc$sdcor[vc$grp == "item"]),
    sprintf("%s_singular=%s", etiqueta, isSingular(m))
  )
}

out <- c(ajustar(d[d$estrato == "cr_mw", ], "h2"),
         ajustar(d, "global"))
writeLines(out, args[2])
cat(out, sep = "\n")
