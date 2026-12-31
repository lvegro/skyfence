# Make data/stars.csv from the HYG star catalogue (hygdata_v41.csv).
# https://github.com/astronexus/HYG-Database (licence CC BY-SA 4.0)
#
#   Rscript tools/make_stars.R path/to/hyg.csv
#
# To get more stars, increase the limit. The file then becomes larger.

limit <- 8    # magnitude: a small number is a bright star, 6 is the limit of the eye
years <- 27   # the catalogue gives positions for 2000; the stars move a little

hyg <- read.csv(commandArgs(trailingOnly = TRUE)[1])
hyg <- hyg[hyg$id != 0 & hyg$mag <= limit, ]   # id 0 is the sun
hyg <- hyg[order(hyg$mag), ]

mas <- 1 / 3.6e6   # milliarcseconds to degrees
stars <- data.frame(
  ra = round((hyg$ra * 15 + hyg$pmra * years * mas / cos(hyg$dec * pi / 180)) %% 360, 4),
  dec = round(hyg$dec + hyg$pmdec * years * mas, 4),
  mag = hyg$mag,
  colour = ifelse(is.na(hyg$ci), 0.6, hyg$ci),
  name = hyg$proper
)
write.csv(stars, "data/stars.csv", row.names = FALSE, quote = FALSE)
cat(nrow(stars), "stars\n")
