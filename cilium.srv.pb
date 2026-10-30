---
- hosts: all
  vars:
    TYPE: cilium
    INSTANCE: main
    # Chart/image version, pinned -- never ride the cilium-cli default. We
    # run the 1.21 prerelease line deliberately: the 1.20 operator omits
    # named-port identity labels (#47214), fixed only in 1.21 (still
    # pre-release as of 2026-10-29; newest stable is 1.20.4). Keep agent and
    # operator versions matched when moving this.
    cilium_version: v1.21.0-pre.3
    # Mirror k3s.srv.pb's derivation (this playbook must render standalone;
    # a previous reference to CLUSTER_DOMAIN without defining it failed the
    # whole render).
    DOMAIN: "{{domain|default('base.yoyodyne.example.net')}}"
    CLUSTER_DOMAIN: "cluster.{{DOMAIN}}"
    BINS:
      - name: install-cilium
        content: |
          cilium install --version {{cilium_version}} $(./bin/yaml2args etc/settings.yaml) $*
      - name: yaml2args
        src: ../yaml2args
        raw: True
    ETC_FILES:
      - name: settings.yaml
        yaml:
          autoDirectNodeRoutes: true
          bandwidthManager:
            enabled: true
            bbr: true
          bpf:
            # linux 6.7 required https://isovalent.com/blog/post/cilium-netkit-a-new-container-networking-paradigm-for-the-ai-era/
            datapathMode: netkit
            distributedLRU:
              enabled: true
            # https://docs.cilium.io/en/latest/operations/performance/tuning/#ebpf-host-routing
            events:
              default:
                rateLimit: 10000
                burstLimit: 50000
            monitorInterval: "10s"
            lbAlgorithmAnnotation: true
            lbExternalClusterIP: true
            lbModeAnnotation: true
            mapDynamicSizeRatio: 0.03
            # https://docs.cilium.io/en/latest/operations/performance/tuning/#ebpf-host-routing
            masquerade: true
            preallocateMaps: true
          # https://docs.cilium.io/en/latest/operations/performance/tuning/#bandwidth-manager
          bpfClockProbe: true
          cluster:
            name: "{{cluster}}"
            id: "{{cluster_id|default(99)}}"
          # Observe unapplied ConfigMap changes without automatically restarting
          # networking. Restart agents deliberately after reviewing the delta.
          configDriftDetection:
            enabled: true
            driftChecker: true
          rollOutCiliumPods: false
          #clusterMesh:
          #  mcsapi:
          #    corednsAutoConfigure:
          #      coredns:
          #        clusterDomain: "{{CLUSTER_DOMAIN}}"
          crdWaitTimeout: 30s
          debug:
            enabled: false
          defaultLBServiceIPAM: nodeipam # lbipam
          # probably not supported on most nic's
          #enableIPv4BIGTCP: true
          #enableIPv6BIGTCP: true
          enableIPv4Masquerade: false
          #enableMasqueradeRouteSource: false
          envoy:
            enabled: true
            log:
              accessLogBufferSize: 16384
              #format_json:
            securityContext:
              capabilities:
                keepCapNetBindService: true
                envoy:
                  # https://docs.cilium.io/en/stable/network/servicemesh/gateway-api/gateway-api/#bind-to-privileged-port
                  # - MORE
                  - NET_BIND_SERVICE
                  - NET_ADMIN
                  - BPF
          externalIPs:
            enabled: true
          gatewayAPI:
            enabled: true
            enableAlpn: true
            hostNetwork:
              enabled: true
          hubble:
            eventQueueSize: 4096
            metrics:
              enabled:
                - dns
                - drop
                - tcp
                - flow
                - flows-to-world
                - port-distribution
                - icmp
                - httpV2
                #- httpV2:exemplars=true;labelsContext=source_ip\,source_namespace\,source_workload\,destination_ip\,destination_namespace\,destination_workload\,traffic_direction
              enableOpenMetrics: true
            peerService:
              clusterDomain: "{{CLUSTER_DOMAIN}}"
            relay:
              enabled: true
            ui:
              enabled: true
              # New chart exposure option; do not publish UI without an explicit
              # Gateway parentRefs/hostnames decision.
              httpRoute:
                enabled: false
          # 1.20 operator identities omit named-port labels (#47214).
          # Fixed in 1.21.0-pre.3; keep agent/operator versions matched.
          identityManagementMode: operator
          # https://docs.cilium.io/en/latest/network/node-ipam/
          # https://github.com/cilium/cilium/issues/38227
          #hostNetwork:
          #  enabled: true
          ingressController:
            enabled: true
            hostNetwork:
              enabled: true
            loadbalancerMode: dedicated
          ipam:
            mode: multi-pool
            operator:
              clusterPoolIPv4PodCIDRList: "[\"{{cluster_cidr}}\"]"
              clusterPoolIPv4MaskSize: 27
              autoCreateCiliumPodIPPools:
                default:
                  # The default pool IS the cluster's planned pod CIDR
                  # (inventory cluster_cidr, cluster_id-derived). A previous
                  # hardcoded 10.10.0.0/16 ignored the inventory and would
                  # collide LAN-wide between clusters under L2 pod
                  # announcements. ipv6 assumes the universal inventory fix
                  # defines cluster_cidr_ipv6 for every cluster.
                  ipv4:
                    cidrs:
                      - "{{cluster_cidr}}"
                    maskSize: "{{cilium_pool_v4_mask_size|default(24)}}"
                  ipv6:
                    cidrs:
                      - "{{cluster_cidr_ipv6}}"
                    maskSize: "{{cilium_pool_v6_mask_size|default(48)}}"
          #ipMasqAgent.enabled: true
          # Native-routing ranges = the pod CIDRs: traffic to these ranges
          # routes as-is (consistent with enableIPv4Masquerade=false and
          # routingMode native). The old derivation from the host interface
          # froze the deploy-day DHCP lease into the chart (workhorse still
          # carries 192.168.0.173/22 from three leases ago) and a link-local
          # for v6 -- the same failure class as the old tls-san aggregation.
          ipv4NativeRoutingCIDR: "{{cluster_cidr}}"
          ipv6NativeRoutingCIDR: "{{cluster_cidr_ipv6}}"
          ipv6:
            enabled: true
          kubeProxyReplacement: true
          kubeProxyReplacementHealthzBindAddr: '0.0.0.0:10256'
          k8sServiceHost: "{{ansible_play_hosts_all[0]}}"
          k8sServicePort: "6443"
          #k8sClientRateLimit:
          #  qps:
          #  burst: 
          # https://docs.cilium.io/en/latest/network/l2-announcements/
          loadBalancer:
            acceleration: best-effort
            #acceleration: native
            dsrDispatch: opt
            l7:
              backend: envoy
            mode: dsr
          l2NeighDiscovery:
            enabled: true
          l2announcements:
            # requires: --devices to be set
            enabled: true
            #leaseDuration: 15s
            #leaseRenewDeadline: 5s
            #leaseRetryPeriod: 2s
          l2podAnnouncements:
            enabled: true
            #interface: 
            interfacePattern: '^(eno|eth)'
          l7Proxy: true
          maglev:
            hashSeed: ei9cYZx0ouKp2Ux0
            tableSize: 2039
          multicast:
            enabled: true
          nodeIPAM:
            enabled: true
          nodePort:
            #autoProtectPortRange: false
            autoProtectPortRange: true
            bindProtection: true
            #directRoutingDevice: eno1
            enabled: true
            # requires: also configure api-server the same?a
            # https://docs.cilium.io/en/stable/network/kubernetes/kubeproxy-free/#nodeport-devices-port-and-bind-settings
            range: "{{nodePort|replace('-', ',')}}"
          prometheus:
            enabled: true
          operator:
            replicas: 1
            prometheus:
              enabled: true
          routingMode: native
          securityContext:
            capabilities:
              # These lists replace chart defaults, rather than extending them.
              # Retain module loading and syslog access, plus explicit BPF for
              # the modern-kernel netkit datapath.
              ciliumAgent:
                - BPF
                - CHOWN
                - DAC_OVERRIDE
                - FOWNER
                - IPC_LOCK
                - KILL
                - NET_ADMIN
                - NET_BIND_SERVICE
                - NET_RAW
                - SETGID
                - SETUID
                - SYS_ADMIN
                - SYS_MODULE
                - SYS_RESOURCE
                - SYSLOG
              cleanCiliumState:
                - NET_ADMIN
                - SYS_ADMIN
                - SYS_MODULE
                - SYS_RESOURCE
          scheduling:
            mode: kube-scheduler
          #sctp.enabled: true
          socketLB:
            enabled: true # ??
            #hostNamespaceOnly: true
          #devices: ____
    CRDS:
      # Required set from Cilium 1.21.0-pre.3's Gateway API installation guide.
      # TLSRoute is now standard; BackendTLSPolicy is required too. Installation
      # ownership must be coordinated with k3s's bundled Gateway API CRD chart.
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_gatewayclasses.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_gateways.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_httproutes.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_referencegrants.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_grpcroutes.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_backendtlspolicies.yaml
      - https://raw.githubusercontent.com/kubernetes-sigs/gateway-api/v1.6.1/config/crd/standard/gateway.networking.k8s.io_tlsroutes.yaml
  tasks:
    - import_tasks: tasks/compfuzor.includes
