import {
  FolderOpen,
  Bell,
  Map,
  Download,
  Building,
  Newspaper,
  Microscope,
  Code,
  Users,
  Heart,
  Home,
  TrendingUp,
  Stethoscope,
  Bike,
  GraduationCap,
  Trophy,
  Droplets,
  Trees,
  Hotel
} from "lucide-react";

export const FEATURE_ICONS = {
  curate: FolderOpen,
  notifications: Bell,
  inspect: Map,
  download: Download
} as const;

export const USE_CASE_ICONS = {
  urbanPlanners: Building,
  journalists: Newspaper,
  researchers: Microscope,
  developers: Code,
  communityGroups: Users,
  publicInstitutions: Heart,
  residents: Home,
  businesses: TrendingUp
} as const;

export const DATASET_ICONS = {
  healthcare: Stethoscope,
  transportation: Bike,
  education: GraduationCap,
  leisure: Trophy,
  amenities: Droplets,
  environment: Trees,
  tourism: Hotel,
  culture: Building,
  social: Users
} as const;
