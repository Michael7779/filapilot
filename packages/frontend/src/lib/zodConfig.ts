import { z } from "zod";

// Die Schutzvorgabe der Oberflaeche verbietet, Programmcode aus Texten zu erzeugen. Zod wuerde das zur Beschleunigung
// probieren und dabei bei jedem Start eine Fehlermeldung in der Browser-Konsole ausloesen.
z.config({ jitless: true });
