import {
  ChartColumn,
  Handshake,
  House,
  Images,
  Info,
  LogIn,
  Mail,
  Map as MapIcon,
  Newspaper,
  Sprout,
  Store,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

// Pictogramme de chaque entrée de navigation : il permet de la reconnaître sans lire.
export const navIcons = {
  home: House,
  plant: Sprout,
  map: MapIcon,
  gallery: Images,
  statistics: ChartColumn,
  about: Info,
  news: Newspaper,
  partners: Handshake,
  contact: Mail,
  marketplace: Store,
  login: LogIn,
  signup: UserPlus,
} satisfies Record<string, LucideIcon>;
