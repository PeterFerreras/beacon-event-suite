import { Link, useRouterState } from "@tanstack/react-router";
import {
  CalendarDays,
  ClipboardCheck,
  FileBarChart,
  LayoutDashboard,
  Mail,
  Settings,
  Tag,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { InstitutionLogos } from "@/components/common/InstitutionLogos";
import { moduleForPath, useAuth } from "@/lib/auth";

const nav = [
  {
    label: "General",
    items: [{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Visitantes",
    items: [
      { title: "Registro", url: "/registro", icon: UserPlus },
      { title: "Visitantes", url: "/visitantes", icon: Users },
    ],
  },
  {
    label: "Eventos",
    items: [
      { title: "Eventos", url: "/eventos", icon: CalendarDays },
      { title: "Invitados", url: "/invitados", icon: UserCheck },
      { title: "Asistencia", url: "/asistencia", icon: ClipboardCheck },
    ],
  },
  {
    label: "Gestion",
    items: [
      { title: "Etiquetas", url: "/etiquetas", icon: Tag },
      { title: "Reportes", url: "/reportes", icon: FileBarChart },
      { title: "Configuracion", url: "/configuracion", icon: Settings },
      { title: "Correo", url: "/correo", icon: Mail },
    ],
  },
];

export function AppSidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { canAccess } = useAuth();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-3">
          <InstitutionLogos className="h-10 w-20 shrink-0 rounded-md bg-white px-1.5 py-1 shadow-sm group-data-[collapsible=icon]:w-10 group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:[&>span:nth-child(2)]:hidden group-data-[collapsible=icon]:[&>span:last-child]:hidden" />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="font-display text-base font-semibold leading-tight text-sidebar-foreground">
              G-Visitantes
            </div>
            <div className="text-[10px] uppercase tracking-widest text-gold">
              Eventos · Protocolo
            </div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {nav.map((group) => {
          const visibleItems = group.items.filter((item) => {
            const module = moduleForPath(item.url);
            return !module || canAccess(module);
          });
          if (!visibleItems.length) return null;
          return (
            <SidebarGroup key={group.label}>
              <SidebarGroupLabel className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleItems.map((item) => {
                    const active = pathname === item.url || pathname.startsWith(item.url + "/");
                    return (
                      <SidebarMenuItem key={item.url}>
                        <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                          <Link to={item.url} className="flex items-center gap-2">
                            <item.icon className="h-4 w-4" />
                            <span>{item.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <div className="px-2 py-2 text-[10px] text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden">
          ASDE · Costa del Faro
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
